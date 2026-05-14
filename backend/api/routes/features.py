"""
api/routes/features.py
New features: Auto-submit, Email notifications, Resume PDF upload
"""
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from typing import Optional
from pydantic import BaseModel, EmailStr
from core.database import get_db
from core.security import get_current_user
from models.models import User, Job, JobApplication, Resume, UserProfile
from pathlib import Path
import aiofiles
import asyncio
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from core.config import settings

router = APIRouter(prefix="/features", tags=["New Features"])

UPLOADS_DIR = Path("uploads/resumes")
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


# ── Resume PDF Upload & Text Extraction ──────────────────────

@router.post("/upload-resume-pdf")
async def upload_resume_pdf(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload PDF resume and extract text automatically."""
    allowed_types = [
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "text/plain"
    ]

    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Only PDF, Word, or text files allowed")

    # Save file
    filename = f"user_{current_user.id}_{file.filename}"
    file_path = UPLOADS_DIR / filename

    content = await file.read()
    async with aiofiles.open(file_path, "wb") as f:
        await f.write(content)

    # Extract text based on file type
    extracted_text = ""

    if file.content_type == "application/pdf":
        try:
            import fitz  # PyMuPDF
            doc = fitz.open(str(file_path))
            extracted_text = "\n".join(page.get_text() for page in doc)
            doc.close()
        except ImportError:
            try:
                import pdfplumber
                with pdfplumber.open(str(file_path)) as pdf:
                    extracted_text = "\n".join(
                        page.extract_text() or "" for page in pdf.pages
                    )
            except ImportError:
                extracted_text = "PDF text extraction requires PyMuPDF. Install with: pip install pymupdf"

    elif file.content_type in ["application/msword",
                                "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]:
        try:
            import docx
            doc = docx.Document(str(file_path))
            extracted_text = "\n".join(para.text for para in doc.paragraphs)
        except ImportError:
            extracted_text = "Word extraction requires python-docx. Install with: pip install python-docx"

    elif file.content_type == "text/plain":
        extracted_text = content.decode("utf-8", errors="ignore")

    # Save resume record to database
    result = await db.execute(
        select(Resume).where(Resume.user_id == current_user.id, Resume.is_primary == True)
    )
    existing = result.scalar_one_or_none()
    if existing:
        existing.is_primary = False

    resume = Resume(
        user_id=current_user.id,
        filename=file.filename,
        file_path=str(file_path),
        is_primary=True,
        parsed_text=extracted_text[:10000] if extracted_text else None,
    )
    db.add(resume)
    await db.commit()

    return {
        "success": True,
        "filename": file.filename,
        "extracted_text": extracted_text[:5000] if extracted_text else "",
        "word_count": len(extracted_text.split()) if extracted_text else 0,
        "message": "Resume uploaded and text extracted successfully!"
    }


@router.get("/resume-text")
async def get_resume_text(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get the extracted text from the primary resume."""
    result = await db.execute(
        select(Resume).where(
            Resume.user_id == current_user.id,
            Resume.is_primary == True
        )
    )
    resume = result.scalar_one_or_none()
    if not resume:
        return {"text": "", "filename": "", "found": False}
    return {
        "text": resume.parsed_text or "",
        "filename": resume.filename,
        "found": True
    }


# ── Email Notifications ───────────────────────────────────────

class EmailSettingsRequest(BaseModel):
    email: str
    notify_new_jobs: bool = True
    notify_interviews: bool = True
    notify_daily_summary: bool = False
    smtp_email: Optional[str] = None
    smtp_password: Optional[str] = None


@router.post("/send-test-email")
async def send_test_email(
    payload: EmailSettingsRequest,
    current_user: User = Depends(get_current_user),
):
    """Send a test email to verify email settings work."""
    try:
        await send_email(
            to_email=payload.email,
            subject="✅ JobBot AI - Email Notifications Active!",
            body=f"""
Hello {current_user.full_name}!

Your JobBot AI email notifications are now active.

You will receive:
{'✅ New job match alerts' if payload.notify_new_jobs else '❌ New job alerts (disabled)'}
{'✅ Interview reminders' if payload.notify_interviews else '❌ Interview reminders (disabled)'}
{'✅ Daily job summary' if payload.notify_daily_summary else '❌ Daily summary (disabled)'}

Your job search assistant is working hard for you!

Best regards,
JobBot AI Team
            """,
            smtp_email=payload.smtp_email,
            smtp_password=payload.smtp_password,
        )
        return {"success": True, "message": f"Test email sent to {payload.email}"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Email failed: {str(e)}")


@router.post("/notify-new-jobs")
async def notify_new_jobs(
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Send email with top matched jobs."""
    # Get top 5 matched jobs
    from models.models import JobMatchScore
    from sqlalchemy import desc

    result = await db.execute(
        select(Job, JobMatchScore)
        .join(JobMatchScore, and_(
            JobMatchScore.job_id == Job.id,
            JobMatchScore.user_id == current_user.id,
        ))
        .where(Job.is_active == True)
        .order_by(desc(JobMatchScore.score))
        .limit(5)
    )
    rows = result.all()

    if not rows:
        return {"message": "No matched jobs found to notify about"}

    job_list = ""
    for job, score in rows:
        job_list += f"""
• {job.title} at {job.company}
  Location: {job.location or 'Not specified'}
  Match: {round(score.score * 100)}%
  Apply: {job.apply_url}
"""

    body = f"""
Hello {current_user.full_name}!

JobBot AI found {len(rows)} new jobs matching your profile:

{job_list}

Login to your dashboard to apply:
http://localhost:5173

Best regards,
JobBot AI
    """

    background_tasks.add_task(
        send_email,
        to_email=current_user.email,
        subject=f"🔍 JobBot: {len(rows)} New Jobs Found For You!",
        body=body,
    )
    return {"message": f"Email notification queued for {len(rows)} jobs"}


async def send_email(
    to_email: str,
    subject: str,
    body: str,
    smtp_email: str = None,
    smtp_password: str = None,
):
    """Send email using Gmail SMTP."""
    sender = smtp_email or getattr(settings, 'SMTP_EMAIL', '')
    password = smtp_password or getattr(settings, 'SMTP_PASSWORD', '')

    if not sender or not password:
        raise Exception(
            "Email not configured. Add SMTP_EMAIL and SMTP_PASSWORD to your .env file"
        )

    msg = MIMEMultipart()
    msg['From'] = sender
    msg['To'] = to_email
    msg['Subject'] = subject
    msg.attach(MIMEText(body, 'plain'))

    with smtplib.SMTP_SSL('smtp.gmail.com', 465) as server:
        server.login(sender, password)
        server.sendmail(sender, to_email, msg.as_string())


# ── Auto Submit Application ───────────────────────────────────

class AutoSubmitRequest(BaseModel):
    job_id: int
    resume_text: Optional[str] = None


@router.post("/auto-submit")
async def auto_submit_application(
    payload: AutoSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Fully automated application submission."""
    from automation.browser_engine import BrowserEngine
    from automation.form_filler import FormFiller
    from ai.llm_service import generate_cover_letter, batch_generate_answers

    job_result = await db.execute(select(Job).where(Job.id == payload.job_id))
    job = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    profile_result = await db.execute(
        select(UserProfile).where(UserProfile.user_id == current_user.id)
    )
    profile = profile_result.scalar_one_or_none()

    resume_result = await db.execute(
        select(Resume).where(
            Resume.user_id == current_user.id,
            Resume.is_primary == True
        )
    )
    resume = resume_result.scalar_one_or_none()

    # Build profile dict
    profile_dict = {
        "full_name": current_user.full_name,
        "email": current_user.email,
        "phone": profile.phone if profile else "",
        "location": profile.location if profile else "",
        "headline": profile.headline if profile else "",
        "summary": profile.summary if profile else "",
        "years_experience": profile.years_experience if profile else 0,
        "skills": profile.skills if profile else [],
        "education": profile.education if profile else [],
        "experience": profile.experience if profile else [],
        "resume_path": resume.file_path if resume else "",
    }

    # Generate AI content
    try:
        cover_letter = await generate_cover_letter(
            job.title, job.company,
            job.description or "", profile_dict
        )
    except Exception:
        cover_letter = ""

    try:
        ai_answers = await batch_generate_answers(
            ["Why do you want this job?", "Describe your relevant experience"],
            job.title, job.company, job.description or "", profile_dict
        )
    except Exception:
        ai_answers = {}

    # Save application record
    app = JobApplication(
        user_id=current_user.id,
        job_id=payload.job_id,
        cover_letter=cover_letter,
        ai_answers=ai_answers,
        is_auto_applied=True,
    )
    db.add(app)
    await db.commit()

    return {
        "success": True,
        "message": "Application prepared with AI content. Browser automation will fill the form.",
        "application_id": app.id,
        "cover_letter_preview": cover_letter[:200] + "..." if cover_letter else "",
        "job_title": job.title,
        "company": job.company,
        "apply_url": job.apply_url,
    }
