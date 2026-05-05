"""
services/ai_matcher.py
Simplified AI job matching using keyword scoring (no sklearn needed).
"""
from typing import List, Optional, Dict, Tuple
import re
from datetime import datetime, timedelta, timezone
from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from models.models import Job, UserProfile, JobPreferences, JobMatchScore
from core.config import settings


def extract_skills_from_text(text: str) -> List[str]:
    skill_patterns = [
        r'\b(Python|Java|JavaScript|TypeScript|C\+\+|Rust|Go|Kotlin|Swift)\b',
        r'\b(React|Angular|Vue|Node\.?js|FastAPI|Django|Flask|Spring)\b',
        r'\b(PostgreSQL|MySQL|MongoDB|Redis|Elasticsearch)\b',
        r'\b(AWS|GCP|Azure|Docker|Kubernetes|Terraform)\b',
        r'\b(Machine Learning|Deep Learning|NLP|TensorFlow|PyTorch)\b',
        r'\b(REST|GraphQL|microservices|API|CI/CD|DevOps|Agile)\b',
    ]
    found = set()
    for pattern in skill_patterns:
        matches = re.findall(pattern, text, re.IGNORECASE)
        found.update(m.lower() for m in matches)
    return list(found)


def skill_overlap_score(user_skills: List[str], job_skills: List[str], job_desc: str) -> float:
    if not user_skills:
        return 0.5
    if not job_skills:
        job_skills = extract_skills_from_text(job_desc or "")
    if not job_skills:
        return 0.5
    user_set = {s.lower() for s in user_skills}
    job_set = {s.lower() for s in job_skills}
    intersection = user_set & job_set
    return len(intersection) / max(len(job_set), 1)


def location_match_score(user_locations: List[str], job_location: Optional[str]) -> float:
    if not job_location:
        return 0.7
    job_loc_lower = job_location.lower()
    if "remote" in job_loc_lower:
        return 1.0
    for loc in user_locations:
        if loc.lower() in job_loc_lower or job_loc_lower in loc.lower():
            return 1.0
    return 0.2


def title_match_score(desired_roles: List[str], job_title: str) -> float:
    job_title_lower = job_title.lower()
    for role in desired_roles:
        role_words = set(role.lower().split())
        title_words = set(job_title_lower.split())
        overlap = role_words & title_words
        if overlap and len(overlap) / len(role_words) >= 0.5:
            return 1.0
        if role.lower() in job_title_lower:
            return 0.9
    return 0.3


def keyword_similarity(profile_text: str, job_text: str) -> float:
    """Simple keyword overlap similarity — no ML needed."""
    profile_words = set(re.findall(r'\b\w{4,}\b', profile_text.lower()))
    job_words = set(re.findall(r'\b\w{4,}\b', job_text.lower()))
    if not profile_words or not job_words:
        return 0.5
    overlap = profile_words & job_words
    return min(1.0, len(overlap) / max(len(job_words) * 0.3, 1))


async def score_job_for_user(
    job: Job,
    profile: UserProfile,
    prefs: JobPreferences,
) -> Tuple[float, float, float, float, str]:
    user_skills = profile.skills or []
    desired_roles = prefs.desired_roles or []
    desired_locations = prefs.desired_locations or []

    skill_sc = skill_overlap_score(user_skills, job.skills_required or [], job.description or "")
    title_sc = title_match_score(desired_roles, job.title)
    loc_sc = location_match_score(desired_locations, job.location)

    profile_text = f"{profile.headline or ''} {profile.summary or ''} {' '.join(user_skills)}"
    job_text = f"{job.title} {job.description or ''}"[:2000]
    semantic_sc = keyword_similarity(profile_text, job_text)

    overall = (
        skill_sc * 0.35 +
        title_sc * 0.30 +
        loc_sc * 0.20 +
        semantic_sc * 0.15
    )
    overall = round(min(1.0, max(0.0, overall)), 3)
    explanation = (
        f"Skill match: {skill_sc:.0%} | "
        f"Title match: {title_sc:.0%} | "
        f"Location: {loc_sc:.0%} | "
        f"Keyword similarity: {semantic_sc:.0%}"
    )
    return overall, skill_sc, title_sc, loc_sc, explanation


async def rank_jobs_for_user(user_id: int, db: AsyncSession, top_n: int = 50) -> List[Dict]:
    profile_result = await db.execute(
        select(UserProfile).where(UserProfile.user_id == user_id)
    )
    profile = profile_result.scalar_one_or_none()

    prefs_result = await db.execute(
        select(JobPreferences).where(JobPreferences.user_id == user_id)
    )
    prefs = prefs_result.scalar_one_or_none()

    if not profile or not prefs:
        return []

    cutoff = datetime.now(timezone.utc) - timedelta(days=settings.JOB_FRESHNESS_DAYS)
    jobs_result = await db.execute(
        select(Job).where(
            and_(Job.is_active == True, Job.collected_at >= cutoff)
        ).limit(200)
    )
    jobs = jobs_result.scalars().all()

    scored = []
    for job in jobs:
        overall, skill_sc, title_sc, loc_sc, explanation = await score_job_for_user(
            job, profile, prefs
        )
        if overall >= prefs.min_match_score:
            existing = await db.execute(
                select(JobMatchScore).where(
                    and_(
                        JobMatchScore.user_id == user_id,
                        JobMatchScore.job_id == job.id,
                    )
                )
            )
            ms = existing.scalar_one_or_none()
            if ms:
                ms.score = overall
                ms.skill_match = skill_sc
                ms.title_match = title_sc
                ms.location_match = loc_sc
                ms.explanation = explanation
            else:
                ms = JobMatchScore(
                    user_id=user_id,
                    job_id=job.id,
                    score=overall,
                    skill_match=skill_sc,
                    title_match=title_sc,
                    location_match=loc_sc,
                    explanation=explanation,
                )
                db.add(ms)
            scored.append({"job": job, "score": overall, "explanation": explanation})

    await db.commit()
    scored.sort(key=lambda x: x["score"], reverse=True)
    return scored[:top_n]