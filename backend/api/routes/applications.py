"""
api/routes/applications.py + dashboard.py (combined for brevity)
Application submission, status tracking, and analytics endpoints.
"""
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func, desc, cast, Date
from typing import List
from datetime import datetime, timedelta, timezone
from core.database import get_db
from core.security import get_current_user
from models.models import Job, JobApplication, ApplicationStatus, User, JobMatchScore
from schemas.schemas import (
    ApplicationSubmitRequest, ApplicationStatusUpdate,
    ApplicationResponse, DashboardStats, JobResponse
)

# Applications router
app_router = APIRouter(prefix="/applications", tags=["Applications"])
# Dashboard router
dash_router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


# ────────────────────────────────────────────────────────────
# Applications
# ────────────────────────────────────────────────────────────

@app_router.post("/submit")
async def submit_application_endpoint(
    payload: ApplicationSubmitRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Submit an application for a job (triggers browser automation)."""
    from services.application_service import submit_application

    # Verify job exists
    job_result = await db.execute(select(Job).where(Job.id == payload.job_id))
    if not job_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Job not found")

    # Check for duplicate application
    existing = await db.execute(
        select(JobApplication).where(
            and_(
                JobApplication.user_id == current_user.id,
                JobApplication.job_id == payload.job_id,
            )
        )
    )
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Already applied to this job")

    # Run application (can be long-running, so run in background for full-auto)
    if payload.mode == "full-auto":
        background_tasks.add_task(
            submit_application,
            current_user.id, payload.job_id,
            payload.mode, payload.custom_cover_letter,
        )
        return {"message": "Auto-application started", "mode": payload.mode}
    else:
        # Semi-auto: run immediately, return result
        result = await submit_application(
            current_user.id, payload.job_id,
            payload.mode, payload.custom_cover_letter,
        )
        return result


@app_router.get("/", response_model=List[ApplicationResponse])
async def list_applications(
    status: str = None,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all applications for the current user."""
    filters = [JobApplication.user_id == current_user.id]
    if status:
        filters.append(JobApplication.status == status)

    result = await db.execute(
        select(JobApplication)
        .where(and_(*filters))
        .order_by(desc(JobApplication.last_updated))
    )
    return result.scalars().all()


@app_router.patch("/{application_id}/status")
async def update_application_status(
    application_id: int,
    payload: ApplicationStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Manually update application status (e.g., mark as interview)."""
    result = await db.execute(
        select(JobApplication).where(
            and_(
                JobApplication.id == application_id,
                JobApplication.user_id == current_user.id,
            )
        )
    )
    app = result.scalar_one_or_none()
    if not app:
        raise HTTPException(status_code=404, detail="Application not found")

    app.status = payload.status
    if payload.notes:
        app.notes = payload.notes
    if payload.interview_date:
        app.interview_date = payload.interview_date
    await db.commit()
    return {"message": "Status updated", "status": payload.status}


@app_router.delete("/{application_id}")
async def delete_application(
    application_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobApplication).where(
            and_(
                JobApplication.id == application_id,
                JobApplication.user_id == current_user.id,
            )
        )
    )
    app = result.scalar_one_or_none()
    if not app:
        raise HTTPException(status_code=404, detail="Not found")
    await db.delete(app)
    await db.commit()
    return {"message": "Deleted"}


# ────────────────────────────────────────────────────────────
# Dashboard Analytics
# ────────────────────────────────────────────────────────────

@dash_router.get("/stats", response_model=DashboardStats)
async def get_dashboard_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Return full dashboard analytics for the current user."""
    uid = current_user.id

    # Status counts
    status_result = await db.execute(
        select(JobApplication.status, func.count(JobApplication.id))
        .where(JobApplication.user_id == uid)
        .group_by(JobApplication.status)
    )
    status_counts = {row[0]: row[1] for row in status_result.all()}

    total = sum(status_counts.values())
    applied = status_counts.get(ApplicationStatus.APPLIED, 0)
    interview = status_counts.get(ApplicationStatus.INTERVIEW, 0)
    offer = status_counts.get(ApplicationStatus.OFFER, 0)
    rejected = status_counts.get(ApplicationStatus.REJECTED, 0)
    pending = status_counts.get(ApplicationStatus.PENDING, 0)

    response_rate = round((interview + offer + rejected) / max(applied, 1) * 100, 1)
    interview_rate = round(interview / max(applied, 1) * 100, 1)
    offer_rate = round(offer / max(applied, 1) * 100, 1)

    # Jobs collected today
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0)
    jobs_today_result = await db.execute(
        select(func.count(Job.id)).where(Job.collected_at >= today_start)
    )
    jobs_today = jobs_today_result.scalar() or 0

    # Applications by day (last 14 days)
    fourteen_days_ago = datetime.now(timezone.utc) - timedelta(days=14)
    daily_result = await db.execute(
        select(
            cast(JobApplication.applied_at, Date).label("day"),
            func.count(JobApplication.id).label("count"),
        )
        .where(
            and_(
                JobApplication.user_id == uid,
                JobApplication.applied_at >= fourteen_days_ago,
            )
        )
        .group_by("day")
        .order_by("day")
    )
    applications_by_day = [
        {"date": str(row.day), "count": row.count}
        for row in daily_result.all()
    ]

    # Top companies applied to
    company_result = await db.execute(
        select(Job.company, func.count(JobApplication.id).label("count"))
        .join(JobApplication, JobApplication.job_id == Job.id)
        .where(JobApplication.user_id == uid)
        .group_by(Job.company)
        .order_by(desc("count"))
        .limit(10)
    )
    top_companies = [{"company": r.company, "count": r.count} for r in company_result.all()]

    # Top matched jobs (not yet applied)
    matched_result = await db.execute(
        select(Job, JobMatchScore)
        .join(JobMatchScore, and_(
            JobMatchScore.job_id == Job.id,
            JobMatchScore.user_id == uid,
        ))
        .outerjoin(JobApplication, and_(
            JobApplication.job_id == Job.id,
            JobApplication.user_id == uid,
        ))
        .where(JobApplication.id == None)  # Not yet applied
        .order_by(desc(JobMatchScore.score))
        .limit(5)
    )
    top_jobs = []
    for job, score in matched_result.all():
        top_jobs.append(JobResponse(
            id=job.id, title=job.title, company=job.company, location=job.location,
            description=job.description, salary_min=job.salary_min, salary_max=job.salary_max,
            job_type=job.job_type, experience_level=job.experience_level,
            skills_required=job.skills_required or [], apply_url=job.apply_url,
            source=job.source, posted_at=job.posted_at,
            match_score=round(score.score, 3),
        ))

    # Recent applications with job info
    recent_result = await db.execute(
        select(JobApplication)
        .where(JobApplication.user_id == uid)
        .order_by(desc(JobApplication.last_updated))
        .limit(10)
    )
    recent_apps = recent_result.scalars().all()

    return DashboardStats(
        total_applications=total,
        applied=applied,
        interview=interview,
        offer=offer,
        rejected=rejected,
        pending=pending,
        response_rate=response_rate,
        interview_rate=interview_rate,
        offer_rate=offer_rate,
        jobs_collected_today=jobs_today,
        top_matched_jobs=top_jobs,
        recent_applications=recent_apps,
        applications_by_day=applications_by_day,
        top_companies=top_companies,
    )
