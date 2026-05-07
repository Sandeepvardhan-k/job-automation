"""
api/routes/jobs.py - FIXED VERSION
Job collection, filtering, and AI matching endpoints.
"""
from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, desc
from typing import List, Optional
from datetime import datetime, timedelta
from core.database import get_db
from core.security import get_current_user
from models.models import Job, JobMatchScore, User
from schemas.schemas import JobResponse, JobCollectionRequest
from services import job_collector, ai_matcher

router = APIRouter(prefix="/jobs", tags=["Jobs"])


@router.post("/collect")
async def trigger_job_collection(
    payload: JobCollectionRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
):
    """Trigger job collection for the current user."""
    background_tasks.add_task(job_collector.collect_jobs_for_user, current_user.id)
    return {"message": "Job collection started in background", "user_id": current_user.id}


@router.get("/matched", response_model=List[JobResponse])
async def get_matched_jobs(
    min_score: float = Query(default=0.3, ge=0.0, le=1.0),
    limit: int = Query(default=50, ge=1, le=100),
    refresh_scores: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get AI-matched jobs ranked by relevance score."""
    if refresh_scores:
        await ai_matcher.rank_jobs_for_user(current_user.id, db)

    result = await db.execute(
        select(Job, JobMatchScore)
        .join(JobMatchScore, and_(
            JobMatchScore.job_id == Job.id,
            JobMatchScore.user_id == current_user.id,
        ))
        .where(
            and_(
                JobMatchScore.score >= min_score,
                Job.is_active == True,
            )
        )
        .order_by(desc(JobMatchScore.score))
        .limit(limit)
    )
    rows = result.all()

    jobs_out = []
    for job, score in rows:
        jobs_out.append(JobResponse(
            id=job.id, title=job.title, company=job.company, location=job.location,
            description=job.description, salary_min=job.salary_min, salary_max=job.salary_max,
            job_type=job.job_type, experience_level=job.experience_level,
            skills_required=job.skills_required or [], apply_url=job.apply_url,
            source=job.source, posted_at=job.posted_at,
            match_score=round(score.score, 3),
            skill_match=round(score.skill_match, 3),
        ))

    return jobs_out


@router.get("/recent", response_model=List[JobResponse])
async def get_recent_jobs(
    days: int = Query(default=7, ge=1, le=30),
    limit: int = Query(default=50, ge=1, le=200),
    source: Optional[str] = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get all recently collected jobs (unfiltered) - NO timezone issues."""
    # Use naive datetime to avoid timezone comparison errors
    cutoff = datetime.now() - timedelta(days=days)
    filters = [Job.is_active == True]
    if source:
        filters.append(Job.source == source)

    result = await db.execute(
        select(Job)
        .where(and_(*filters))
        .order_by(desc(Job.id))
        .limit(limit)
    )
    jobs = result.scalars().all()
    return [
        JobResponse(
            id=j.id, title=j.title, company=j.company, location=j.location,
            description=j.description, salary_min=j.salary_min, salary_max=j.salary_max,
            job_type=j.job_type, experience_level=j.experience_level,
            skills_required=j.skills_required or [], apply_url=j.apply_url,
            source=j.source, posted_at=j.posted_at,
        )
        for j in jobs
    ]


@router.get("/all", response_model=List[JobResponse])
async def get_all_jobs(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get ALL jobs in the database regardless of date."""
    result = await db.execute(
        select(Job)
        .where(Job.is_active == True)
        .order_by(desc(Job.id))
        .limit(limit)
    )
    jobs = result.scalars().all()
    return [
        JobResponse(
            id=j.id, title=j.title, company=j.company, location=j.location,
            description=j.description, salary_min=j.salary_min, salary_max=j.salary_max,
            job_type=j.job_type, experience_level=j.experience_level,
            skills_required=j.skills_required or [], apply_url=j.apply_url,
            source=j.source, posted_at=j.posted_at,
        )
        for j in jobs
    ]


@router.get("/{job_id}", response_model=JobResponse)
async def get_job(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Job).where(Job.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return JobResponse(
        id=job.id, title=job.title, company=job.company, location=job.location,
        description=job.description, salary_min=job.salary_min, salary_max=job.salary_max,
        job_type=job.job_type, experience_level=job.experience_level,
        skills_required=job.skills_required or [], apply_url=job.apply_url,
        source=job.source, posted_at=job.posted_at,
    )
