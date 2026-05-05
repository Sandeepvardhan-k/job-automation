"""
services/job_collector.py
Job collection engine: fetches jobs from multiple sources,
applies time-based filtering (last 2-3 days), deduplicates.
"""
import hashlib
import asyncio
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Dict, Any
import httpx
from bs4 import BeautifulSoup
from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from models.models import Job, User, JobPreferences, JobSource
from core.config import settings
from core.celery_app import celery_app
from core.database import AsyncSessionLocal
from fake_useragent import UserAgent


ua = UserAgent()


def make_external_id(source: str, raw_id: str) -> str:
    """Create a stable unique ID for deduplication."""
    return hashlib.md5(f"{source}:{raw_id}".encode()).hexdigest()


def is_fresh(posted_at: datetime, days: int = 3) -> bool:
    """Check if a job was posted within the freshness window."""
    if not posted_at:
        return True  # Include if no date available
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    if posted_at.tzinfo is None:
        posted_at = posted_at.replace(tzinfo=timezone.utc)
    return posted_at >= cutoff


# ────────────────────────────────────────────────────────────
# Source: Adzuna API (free tier available)
# ────────────────────────────────────────────────────────────

async def fetch_adzuna_jobs(
    roles: List[str], locations: List[str], days: int = 3
) -> List[Dict]:
    """Fetch jobs from Adzuna API."""
    if not settings.ADZUNA_APP_ID or not settings.ADZUNA_APP_KEY:
        logger.warning("Adzuna credentials not configured, skipping")
        return []

    jobs = []
    cutoff_date = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")

    async with httpx.AsyncClient(timeout=30) as client:
        for role in roles[:3]:  # Limit concurrent requests
            for location in locations[:2]:
                try:
                    country = "in"  # India; change to "gb", "us", etc.
                    url = f"https://api.adzuna.com/v1/api/jobs/{country}/search/1"
                    params = {
                        "app_id": settings.ADZUNA_APP_ID,
                        "app_key": settings.ADZUNA_APP_KEY,
                        "results_per_page": 20,
                        "what": role,
                        "where": location,
                        "max_days_old": days,
                        "sort_by": "date",
                        "content-type": "application/json",
                    }
                    resp = await client.get(url, params=params)
                    resp.raise_for_status()
                    data = resp.json()

                    for item in data.get("results", []):
                        posted_str = item.get("created", "")
                        posted_at = None
                        if posted_str:
                            try:
                                posted_at = datetime.fromisoformat(posted_str.replace("Z", "+00:00")).replace(tzinfo=None)
                            except ValueError:
                                pass

                        if posted_at and not is_fresh(posted_at, days):
                            continue

                        jobs.append({
                            "external_id": make_external_id("adzuna", item.get("id", "")),
                            "title": item.get("title", ""),
                            "company": item.get("company", {}).get("display_name", "Unknown"),
                            "location": item.get("location", {}).get("display_name", location),
                            "description": item.get("description", ""),
                            "salary_min": item.get("salary_min"),
                            "salary_max": item.get("salary_max"),
                            "job_type": "full-time",
                            "apply_url": item.get("redirect_url", ""),
                            "source": JobSource.ADZUNA,
                            "posted_at": posted_at,
                            "raw_data": item,
                        })
                    await asyncio.sleep(0.5)  # Rate limit
                except Exception as e:
                    logger.error(f"Adzuna error for {role} in {location}: {e}")

    return jobs


# ────────────────────────────────────────────────────────────
# Source: Indeed RSS (free, no key needed)
# ────────────────────────────────────────────────────────────

async def fetch_indeed_rss(roles: List[str], locations: List[str], days: int = 3) -> List[Dict]:
    """Scrape Indeed via their public RSS feed."""
    jobs = []
    headers = {"User-Agent": ua.random}

    async with httpx.AsyncClient(timeout=30, headers=headers) as client:
        for role in roles[:3]:
            for location in locations[:2]:
                try:
                    url = "https://www.indeed.com/rss"
                    params = {
                        "q": role,
                        "l": location,
                        "fromage": days,  # jobs from last N days
                        "sort": "date",
                    }
                    resp = await client.get(url, params=params)
                    soup = BeautifulSoup(resp.text, "xml")

                    for item in soup.find_all("item")[:20]:
                        title_tag = item.find("title")
                        link_tag = item.find("link")
                        desc_tag = item.find("description")
                        pub_date_tag = item.find("pubDate")

                        if not title_tag or not link_tag:
                            continue

                        posted_at = None
                        if pub_date_tag:
                            try:
                                from email.utils import parsedate_to_datetime
                                posted_at = parsedate_to_datetime(pub_date_tag.text)
                            except Exception:
                                pass

                        if posted_at and not is_fresh(posted_at, days):
                            continue

                        raw_id = link_tag.text.strip()
                        jobs.append({
                            "external_id": make_external_id("indeed", raw_id),
                            "title": title_tag.text.strip(),
                            "company": "Unknown",  # RSS doesn't always include
                            "location": location,
                            "description": desc_tag.text[:2000] if desc_tag else "",
                            "apply_url": raw_id,
                            "source": JobSource.INDEED,
                            "posted_at": posted_at,
                            "raw_data": {},
                        })
                    await asyncio.sleep(1)
                except Exception as e:
                    logger.error(f"Indeed RSS error for {role} in {location}: {e}")

    return jobs


# ────────────────────────────────────────────────────────────
# Database Storage
# ────────────────────────────────────────────────────────────

async def save_jobs(jobs: List[Dict], db: AsyncSession) -> int:
    """Save jobs to DB, skip duplicates. Returns count of new jobs."""
    new_count = 0
    for job_data in jobs:
        external_id = job_data.get("external_id")
        if not external_id:
            continue

        # Check for duplicate
        existing = await db.execute(
            select(Job).where(Job.external_id == external_id)
        )
        if existing.scalar_one_or_none():
            continue

        job = Job(
            external_id=external_id,
            title=job_data.get("title", ""),
            company=job_data.get("company", "Unknown"),
            location=job_data.get("location"),
            description=job_data.get("description"),
            salary_min=job_data.get("salary_min"),
            salary_max=job_data.get("salary_max"),
            job_type=job_data.get("job_type"),
            apply_url=job_data.get("apply_url", ""),
            source=job_data.get("source", JobSource.OTHER),
            posted_at=job_data.get("posted_at").replace(tzinfo=None) if job_data.get("posted_at") else None,
            skills_required=job_data.get("skills_required", []),
            raw_data=job_data.get("raw_data", {}),
        )
        db.add(job)
        new_count += 1

    await db.commit()
    return new_count


# ────────────────────────────────────────────────────────────
# Main Collection Orchestrator
# ────────────────────────────────────────────────────────────

async def collect_jobs_for_user(user_id: int) -> Dict[str, int]:
    """Collect fresh jobs for a specific user based on their preferences."""
    async with AsyncSessionLocal() as db:
        # Load user preferences
        prefs_result = await db.execute(
            select(JobPreferences).where(JobPreferences.user_id == user_id)
        )
        prefs = prefs_result.scalar_one_or_none()
        if not prefs:
            logger.warning(f"No preferences for user {user_id}")
            return {"new_jobs": 0}

        roles = prefs.desired_roles or ["Software Engineer"]
        locations = prefs.desired_locations or ["Remote"]
        days = settings.JOB_FRESHNESS_DAYS

        logger.info(f"Collecting jobs for user {user_id}: {roles} in {locations}")

        # Fetch from all enabled sources concurrently
        tasks = []
        sources = prefs.sources or ["adzuna", "indeed"]

        if "adzuna" in sources:
            tasks.append(fetch_adzuna_jobs(roles, locations, days))
        if "indeed" in sources:
            tasks.append(fetch_indeed_rss(roles, locations, days))

        results = await asyncio.gather(*tasks, return_exceptions=True)

        all_jobs = []
        for result in results:
            if isinstance(result, list):
                all_jobs.extend(result)
            elif isinstance(result, Exception):
                logger.error(f"Source error: {result}")

        new_count = await save_jobs(all_jobs, db)
        logger.info(f"Saved {new_count} new jobs for user {user_id}")
        return {"new_jobs": new_count, "total_fetched": len(all_jobs)}


# Celery task wrapper
@celery_app.task(name="services.job_collector.collect_jobs_for_all_users")
def collect_jobs_for_all_users():
    """Celery beat task: collect jobs for every active user."""
    import asyncio

    async def _run():
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(User).where(User.is_active == True))
            users = result.scalars().all()
            for user in users:
                await collect_jobs_for_user(user.id)

    asyncio.run(_run())
