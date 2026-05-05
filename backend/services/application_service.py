"""
services/application_service.py
Orchestrates the full application submission pipeline:
1. Load user + job data
2. Generate AI cover letter and answers
3. Launch browser and navigate to application
4. Fill form automatically
5. Submit or hand off to user (semi-auto mode)
6. Update tracking records
"""
import asyncio
from datetime import datetime, timezone
from typing import Dict, Optional
from loguru import logger
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func
from models.models import (
    Job, User, UserProfile, JobApplication, Resume,
    ApplicationStatus, JobPreferences
)
from core.celery_app import celery_app
from core.database import AsyncSessionLocal
from automation.browser_engine import BrowserEngine
from automation.form_filler import FormFiller
from ai.llm_service import (
    generate_cover_letter,
    batch_generate_answers,
    analyze_job_requirements,
)


# ────────────────────────────────────────────────────────────
# Core Application Pipeline
# ────────────────────────────────────────────────────────────

async def submit_application(
    user_id: int,
    job_id: int,
    mode: str = "semi-auto",
    custom_cover_letter: Optional[str] = None,
    db: AsyncSession = None,
) -> Dict:
    """
    Full application pipeline for a single job.
    mode: 'semi-auto' = fill form but wait for user to submit
          'full-auto'  = fill and auto-submit
    """
    result = {
        "success": False,
        "application_id": None,
        "mode": mode,
        "errors": [],
        "screenshot_path": None,
    }

    async with (db or AsyncSessionLocal()) as session:
        # Load required data
        user_result = await session.execute(select(User).where(User.id == user_id))
        user = user_result.scalar_one_or_none()
        if not user:
            result["errors"].append("User not found")
            return result

        job_result = await session.execute(select(Job).where(Job.id == job_id))
        job = job_result.scalar_one_or_none()
        if not job:
            result["errors"].append("Job not found")
            return result

        profile_result = await session.execute(
            select(UserProfile).where(UserProfile.user_id == user_id)
        )
        profile = profile_result.scalar_one_or_none()

        resume_result = await session.execute(
            select(Resume).where(
                and_(Resume.user_id == user_id, Resume.is_primary == True)
            )
        )
        resume = resume_result.scalar_one_or_none()

        # Build profile dict for AI
        profile_dict = _profile_to_dict(user, profile)

        # ── Step 1: Generate AI content ──────────────────────
        logger.info(f"Generating AI content for job {job_id}")

        cover_letter = custom_cover_letter
        if not cover_letter:
            try:
                cover_letter = await generate_cover_letter(
                    job.title, job.company,
                    job.description or "", profile_dict
                )
            except Exception as e:
                logger.error(f"Cover letter generation failed: {e}")
                cover_letter = ""

        # Analyze job to find common application questions
        job_analysis = {}
        try:
            job_analysis = await analyze_job_requirements(job.description or "")
        except Exception as e:
            logger.warning(f"Job analysis failed: {e}")

        # Generate answers to typical application questions
        common_questions = [
            "Why do you want to work at this company?",
            "Describe your relevant experience for this role.",
            "What are your greatest strengths?",
        ]
        ai_answers = {}
        try:
            ai_answers = await batch_generate_answers(
                common_questions,
                job.title, job.company,
                job.description or "", profile_dict
            )
        except Exception as e:
            logger.error(f"Answer generation failed: {e}")

        # ── Step 2: Create application record ─────────────────
        application = JobApplication(
            user_id=user_id,
            job_id=job_id,
            status=ApplicationStatus.PENDING,
            cover_letter=cover_letter,
            ai_answers=ai_answers,
            is_auto_applied=(mode == "full-auto"),
        )
        session.add(application)
        await session.flush()  # Get application.id

        # ── Step 3: Browser Automation ────────────────────────
        browser = BrowserEngine()
        form_filler = FormFiller(browser)

        try:
            await browser.start()
            page = await browser.new_page()

            # Navigate to job application page
            success = await browser.navigate(page, job.apply_url)
            if not success:
                result["errors"].append(f"Could not navigate to {job.apply_url}")
                application.status = ApplicationStatus.WITHDRAWN
                await session.commit()
                return result

            # Check for CAPTCHA
            if await browser.detect_and_handle_captcha(page):
                result["errors"].append("CAPTCHA detected - manual intervention needed")
                screenshot = await browser.screenshot(page, f"captcha_{job_id}")
                result["screenshot_path"] = screenshot
                application.screenshot_path = screenshot
                await session.commit()
                return result

            # Fill the form
            job_info = {"cover_letter": cover_letter}
            fill_report = await form_filler.fill_form(
                page, profile_dict, job_info,
                ai_answers=ai_answers,
                resume_path=resume.file_path if resume else None,
            )

            # Take screenshot before submission
            screenshot = await browser.screenshot(page, f"pre_submit_{job_id}")
            result["screenshot_path"] = screenshot
            application.screenshot_path = screenshot

            if mode == "full-auto":
                # Try to find and click submit button
                submitted = await _auto_submit(page, browser)
                if submitted:
                    application.status = ApplicationStatus.APPLIED
                    application.applied_at = datetime.now(timezone.utc)
                    result["success"] = True
                    logger.info(f"Auto-submitted application for job {job_id}")
                else:
                    result["errors"].append("Could not find submit button")
            else:
                # Semi-auto: form is filled, user takes over
                application.status = ApplicationStatus.PENDING
                result["success"] = True
                result["message"] = "Form filled. Please review and submit manually."
                logger.info(f"Semi-auto fill complete for job {job_id}")

        except Exception as e:
            logger.error(f"Browser automation error: {e}")
            result["errors"].append(str(e))
        finally:
            await browser.stop()

        result["application_id"] = application.id
        await session.commit()

    return result


async def _auto_submit(page, browser: BrowserEngine) -> bool:
    """Attempt to find and click the submit button."""
    submit_selectors = [
        "button[type='submit']",
        "input[type='submit']",
        "button:has-text('Submit')",
        "button:has-text('Apply')",
        "button:has-text('Send Application')",
        "[data-testid*='submit']",
        ".submit-btn",
        "#submit",
    ]
    for selector in submit_selectors:
        try:
            elem = await page.query_selector(selector)
            if elem and await elem.is_visible():
                await browser.scroll_to_element(page, selector)
                await page.click(selector)
                await page.wait_for_load_state("networkidle", timeout=10000)
                return True
        except Exception:
            continue
    return False


# ────────────────────────────────────────────────────────────
# Auto-Apply Batch (Celery Task)
# ────────────────────────────────────────────────────────────

@celery_app.task(name="services.application_service.run_auto_applications")
def run_auto_applications():
    """Celery task: auto-apply for users with auto_apply_enabled."""
    asyncio.run(_batch_auto_apply())


async def _batch_auto_apply():
    async with AsyncSessionLocal() as db:
        # Load users with auto-apply enabled
        result = await db.execute(
            select(UserProfile, JobPreferences)
            .join(JobPreferences, JobPreferences.user_id == UserProfile.user_id)
            .where(JobPreferences.auto_apply_enabled == True)
        )
        rows = result.all()

        for profile, prefs in rows:
            await _apply_for_user(profile.user_id, prefs, db)


async def _apply_for_user(user_id: int, prefs: JobPreferences, db: AsyncSession):
    """Auto-apply to top matched jobs for a user."""
    from services.ai_matcher import rank_jobs_for_user

    matched = await rank_jobs_for_user(user_id, db, top_n=prefs.max_daily_applications)

    # Check how many applied today
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0)
    today_count_result = await db.execute(
        select(func.count(JobApplication.id)).where(
            and_(
                JobApplication.user_id == user_id,
                JobApplication.applied_at >= today_start,
            )
        )
    )
    today_count = today_count_result.scalar() or 0
    remaining = prefs.max_daily_applications - today_count

    for item in matched[:remaining]:
        job = item["job"]
        # Skip if already applied
        existing = await db.execute(
            select(JobApplication).where(
                and_(
                    JobApplication.user_id == user_id,
                    JobApplication.job_id == job.id,
                )
            )
        )
        if existing.scalar_one_or_none():
            continue

        await submit_application(user_id, job.id, mode="full-auto", db=db)
        await asyncio.sleep(5)  # Pace between applications


def _profile_to_dict(user: User, profile: Optional[UserProfile]) -> Dict:
    """Convert ORM objects to a plain dict for AI services."""
    base = {
        "full_name": user.full_name,
        "email": user.email,
    }
    if profile:
        base.update({
            "phone": profile.phone,
            "location": profile.location,
            "linkedin_url": profile.linkedin_url,
            "github_url": profile.github_url,
            "portfolio_url": profile.portfolio_url,
            "headline": profile.headline,
            "summary": profile.summary,
            "years_experience": profile.years_experience,
            "education": profile.education or [],
            "experience": profile.experience or [],
            "skills": profile.skills or [],
        })
    return base
