"""
api/routes/resume_tailor.py
Resume Tailoring Feature:
- Takes uploaded resume + job details
- AI rewrites resume to match job requirements
- Generates a downloadable tailored PDF/text resume
"""
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel
from typing import Optional
from core.database import get_db
from core.security import get_current_user
from models.models import User, Job, Resume, UserProfile
import httpx
import json
import asyncio
from core.config import settings

router = APIRouter(prefix="/resume", tags=["Resume Tailoring"])

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"


async def call_gemini(prompt: str, max_tokens: int = 2000) -> str:
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=60) as client:
                response = await client.post(
                    f"{GEMINI_URL}?key={settings.GEMINI_API_KEY}",
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "maxOutputTokens": max_tokens,
                            "temperature": 0.7
                        }
                    }
                )
                if response.status_code == 429:
                    await asyncio.sleep(15 * (attempt + 1))
                    continue
                response.raise_for_status()
                data = response.json()
                return data["candidates"][0]["content"]["parts"][0]["text"].strip()
        except Exception as e:
            if attempt == 2:
                raise e
            await asyncio.sleep(5)
    raise Exception("Gemini API failed after 3 attempts")


def extract_json(text: str) -> dict:
    text = text.replace("```json", "").replace("```", "").strip()
    start = text.find("{")
    end = text.rfind("}") + 1
    if start != -1 and end > start:
        text = text[start:end]
    return json.loads(text)


class TailorRequest(BaseModel):
    job_id: int
    resume_text: Optional[str] = None  # Optional - will use uploaded resume if not provided


class TailorResponse(BaseModel):
    tailored_resume: str
    changes_made: list
    keywords_added: list
    match_improvement: str
    job_title: str
    company: str


@router.post("/tailor")
async def tailor_resume_for_job(
    payload: TailorRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Tailor the user's resume specifically for a job.
    Uses uploaded resume or provided text.
    Returns a complete rewritten resume optimized for that job.
    """
    # Get job details
    job_result = await db.execute(select(Job).where(Job.id == payload.job_id))
    job = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    # Get resume text
    resume_text = payload.resume_text
    if not resume_text:
        resume_result = await db.execute(
            select(Resume).where(
                Resume.user_id == current_user.id,
                Resume.is_primary == True
            )
        )
        resume = resume_result.scalar_one_or_none()
        if resume and resume.parsed_text:
            resume_text = resume.parsed_text
        else:
            raise HTTPException(
                status_code=400,
                detail="No resume found. Please upload your resume in My Profile first."
            )

    # Get user profile for additional details
    profile_result = await db.execute(
        select(UserProfile).where(UserProfile.user_id == current_user.id)
    )
    profile = profile_result.scalar_one_or_none()

    prompt = f"""You are an expert resume writer and ATS optimization specialist.

Your task: Rewrite this resume to be perfectly tailored for the specific job below.

═══════════════════════════════════════
TARGET JOB
═══════════════════════════════════════
Job Title: {job.title}
Company: {job.company}
Location: {job.location or 'Not specified'}
Job Description:
{(job.description or '')[:2000]}

═══════════════════════════════════════
ORIGINAL RESUME
═══════════════════════════════════════
{resume_text[:3000]}

═══════════════════════════════════════
TAILORING INSTRUCTIONS
═══════════════════════════════════════
1. Keep ALL personal information exactly the same (name, email, phone, LinkedIn)
2. Rewrite the Professional Summary to specifically target this role and company
3. Reorder skills to put the most relevant ones first
4. Rewrite experience bullet points to emphasize skills and achievements relevant to this job
5. Use exact keywords from the job description naturally
6. Quantify achievements with numbers where possible (%, $, users, etc.)
7. Keep education section unchanged
8. Make it ATS-friendly - use simple formatting
9. Do NOT invent false experience - only enhance what exists

Return ONLY this JSON (no other text):
{{
  "tailored_resume": "FULL REWRITTEN RESUME TEXT HERE - use \\n for line breaks",
  "changes_made": [
    "Rewrote professional summary to highlight {job.title} relevant skills",
    "Moved Python and FastAPI to top of skills section",
    "Added 3 quantified achievements to work experience",
    "Incorporated 8 keywords from job description"
  ],
  "keywords_added": ["keyword1", "keyword2", "keyword3", "keyword4"],
  "match_improvement": "Estimated ATS match improved from 45% to 78%",
  "summary_of_changes": "Tailored 4 major sections specifically for {job.title} at {job.company}"
}}"""

    try:
        result = await call_gemini(prompt, max_tokens=3000)
        data = extract_json(result)

        return {
            "tailored_resume": data.get("tailored_resume", ""),
            "changes_made": data.get("changes_made", []),
            "keywords_added": data.get("keywords_added", []),
            "match_improvement": data.get("match_improvement", ""),
            "summary_of_changes": data.get("summary_of_changes", ""),
            "job_title": job.title,
            "company": job.company,
            "job_id": job.id,
        }

    except json.JSONDecodeError:
        raise HTTPException(
            status_code=500,
            detail="Resume tailoring failed - please try again"
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Resume tailoring failed: {str(e)}")


@router.get("/tailor/{job_id}/preview")
async def preview_tailored_resume(
    job_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Quick preview - just get the tailored resume text."""
    return await tailor_resume_for_job(
        TailorRequest(job_id=job_id),
        current_user=current_user,
        db=db
    )
