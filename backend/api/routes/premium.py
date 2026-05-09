"""
api/routes/premium.py
Premium features: ATS Scanner, Cover Letter, Interview Prep, Analytics
"""
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func, text
from typing import Optional, List
from pydantic import BaseModel
from core.database import get_db
from core.security import get_current_user
from models.models import User, JobApplication, Job, ApplicationStatus
import httpx
import json
from core.config import settings

router = APIRouter(prefix="/premium", tags=["Premium Features"])

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent"


async def call_gemini(prompt: str, max_tokens: int = 1500) -> str:
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(
            f"{GEMINI_URL}?key={settings.GEMINI_API_KEY}",
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"maxOutputTokens": max_tokens, "temperature": 0.7}
            }
        )
        response.raise_for_status()
        data = response.json()
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()


# ── Schemas ──────────────────────────────────────────────────

class ATSRequest(BaseModel):
    resume_text: str
    job_description: str
    job_title: Optional[str] = ""


class CoverLetterRequest(BaseModel):
    job_id: int
    resume_text: str
    tone: Optional[str] = "professional"


class InterviewPrepRequest(BaseModel):
    job_id: int
    resume_text: str


class TailorResumeRequest(BaseModel):
    resume_text: str
    job_description: str
    job_title: Optional[str] = ""


# ── ATS Resume Scanner ────────────────────────────────────────

@router.post("/ats-scan")
async def scan_resume_ats(
    payload: ATSRequest,
    current_user: User = Depends(get_current_user),
):
    """Scan resume against job description for ATS compatibility."""
    prompt = f"""You are an ATS (Applicant Tracking System) expert. Analyze this resume against the job description.

JOB TITLE: {payload.job_title}
JOB DESCRIPTION:
{payload.job_description[:2000]}

RESUME:
{payload.resume_text[:3000]}

Provide a detailed ATS analysis in this EXACT JSON format (no markdown, just JSON):
{{
  "overall_score": 78,
  "grade": "B+",
  "keyword_score": 82,
  "format_score": 75,
  "experience_score": 80,
  "matched_keywords": ["Python", "FastAPI", "SQL"],
  "missing_keywords": ["Docker", "Kubernetes", "AWS"],
  "strengths": [
    "Strong Python experience mentioned multiple times",
    "Relevant project experience matches job requirements"
  ],
  "improvements": [
    "Add Docker and Kubernetes to skills section",
    "Quantify achievements with numbers and percentages",
    "Add more action verbs at start of bullet points"
  ],
  "keyword_suggestions": ["microservices", "REST API", "CI/CD"],
  "summary": "Your resume is a good match but missing some key technical keywords that ATS systems will look for."
}}

Return ONLY valid JSON."""

    try:
        result = await call_gemini(prompt, max_tokens=1500)
        result = result.replace("```json", "").replace("```", "").strip()
        data = json.loads(result)
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"ATS scan failed: {str(e)}")


# ── Cover Letter Generator ────────────────────────────────────

@router.post("/cover-letter")
async def generate_cover_letter(
    payload: CoverLetterRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate a personalized cover letter for a specific job."""
    # Get job details
    job_result = await db.execute(select(Job).where(Job.id == payload.job_id))
    job = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    prompt = f"""Write a compelling, personalized cover letter for this job application.

JOB: {job.title} at {job.company}
LOCATION: {job.location}
JOB DESCRIPTION: {(job.description or '')[:1500]}

APPLICANT RESUME:
{payload.resume_text[:2000]}

TONE: {payload.tone}

Requirements:
- 3 strong paragraphs (opening hook, why I fit, why this company)
- 250-300 words total
- Specific and concrete, citing actual experience from resume
- {payload.tone.capitalize()} tone
- First person, confident but not arrogant
- End with a clear call to action
- Do NOT include date, address, "Dear Hiring Manager" or signatures

Write ONLY the cover letter body paragraphs."""

    try:
        cover_letter = await call_gemini(prompt, max_tokens=800)
        return {
            "cover_letter": cover_letter,
            "job_title": job.title,
            "company": job.company,
            "word_count": len(cover_letter.split()),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Cover letter generation failed: {str(e)}")


# ── Interview Prep ────────────────────────────────────────────

@router.post("/interview-prep")
async def generate_interview_prep(
    payload: InterviewPrepRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate likely interview questions with suggested answers."""
    job_result = await db.execute(select(Job).where(Job.id == payload.job_id))
    job = job_result.scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")

    prompt = f"""You are an expert interview coach. Generate interview prep material for this job.

JOB: {job.title} at {job.company}
JOB DESCRIPTION: {(job.description or '')[:1500]}

CANDIDATE RESUME:
{payload.resume_text[:2000]}

Generate interview preparation in this EXACT JSON format (no markdown):
{{
  "technical_questions": [
    {{
      "question": "Can you explain your experience with Python and FastAPI?",
      "difficulty": "Medium",
      "tip": "Focus on specific projects and measurable outcomes",
      "suggested_answer": "In my previous role at..., I built REST APIs using FastAPI that handled 10,000+ requests/day..."
    }}
  ],
  "behavioral_questions": [
    {{
      "question": "Tell me about a time you faced a difficult technical challenge",
      "difficulty": "Medium",
      "tip": "Use STAR method: Situation, Task, Action, Result",
      "suggested_answer": "At my previous company, we had a performance issue where..."
    }}
  ],
  "company_questions": [
    {{
      "question": "Why do you want to work at {job.company}?",
      "tip": "Research the company beforehand",
      "suggested_answer": "I'm particularly excited about {job.company} because..."
    }}
  ],
  "questions_to_ask": [
    "What does success look like in the first 90 days?",
    "What are the biggest technical challenges the team is currently facing?",
    "How does the team handle code reviews and knowledge sharing?"
  ],
  "key_topics_to_study": ["Topic 1", "Topic 2", "Topic 3"],
  "salary_negotiation_tip": "Based on this role, research market rates on Glassdoor and LinkedIn Salary"
}}

Return ONLY valid JSON with 3 technical questions, 3 behavioral questions, and 2 company questions."""

    try:
        result = await call_gemini(prompt, max_tokens=2000)
        result = result.replace("```json", "").replace("```", "").strip()
        data = json.loads(result)
        data["job_title"] = job.title
        data["company"] = job.company
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Interview prep failed: {str(e)}")


# ── Resume Tailor ────────────────────────────────────────────

@router.post("/tailor-resume")
async def tailor_resume(
    payload: TailorResumeRequest,
    current_user: User = Depends(get_current_user),
):
    """Tailor resume bullet points to match job description."""
    prompt = f"""You are a professional resume writer. Tailor this resume to better match the job description.

JOB TITLE: {payload.job_title}
JOB DESCRIPTION:
{payload.job_description[:1500]}

CURRENT RESUME:
{payload.resume_text[:2000]}

Rewrite the resume experience bullet points to:
1. Use keywords from the job description naturally
2. Quantify achievements with numbers where possible
3. Start each bullet with a strong action verb
4. Highlight most relevant experience first

Return in this EXACT JSON format (no markdown):
{{
  "tailored_bullets": [
    "Developed and maintained Python-based REST APIs using FastAPI, serving 50,000+ daily users",
    "Reduced database query time by 40% through PostgreSQL optimization and indexing",
    "Led cross-functional team of 5 engineers to deliver microservices architecture on schedule"
  ],
  "added_keywords": ["microservices", "REST API", "optimization"],
  "summary_rewrite": "Results-driven Software Engineer with 3+ years building scalable Python applications...",
  "skills_to_highlight": ["Python", "FastAPI", "PostgreSQL", "Docker"],
  "improvement_tips": [
    "Add specific metrics to each bullet point",
    "Move most relevant experience to top"
  ]
}}

Return ONLY valid JSON."""

    try:
        result = await call_gemini(prompt, max_tokens=1500)
        result = result.replace("```json", "").replace("```", "").strip()
        data = json.loads(result)
        return data
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Resume tailoring failed: {str(e)}")


# ── Analytics ─────────────────────────────────────────────────

@router.get("/analytics")
async def get_analytics(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get detailed application analytics for charts."""
    uid = current_user.id

    # Applications by status
    status_result = await db.execute(
        select(JobApplication.status, func.count(JobApplication.id))
        .where(JobApplication.user_id == uid)
        .group_by(JobApplication.status)
    )
    status_counts = {row[0]: row[1] for row in status_result.all()}

    # Applications by day (last 30 days)
    daily_result = await db.execute(
        text("""
            SELECT DATE(applied_at) as day, COUNT(*) as count
            FROM job_applications
            WHERE user_id = :uid AND applied_at IS NOT NULL
            AND applied_at >= NOW() - INTERVAL '30 days'
            GROUP BY DATE(applied_at)
            ORDER BY day
        """),
        {"uid": uid}
    )
    daily_apps = [{"date": str(row[0]), "count": row[1]} for row in daily_result.all()]

    # Top companies applied to
    company_result = await db.execute(
        select(Job.company, func.count(JobApplication.id).label("count"))
        .join(JobApplication, JobApplication.job_id == Job.id)
        .where(JobApplication.user_id == uid)
        .group_by(Job.company)
        .order_by(func.count(JobApplication.id).desc())
        .limit(8)
    )
    top_companies = [{"company": r[0], "count": r[1]} for r in company_result.all()]

    # Average match score
    score_result = await db.execute(
        select(func.avg(JobApplication.match_score))
        .where(and_(JobApplication.user_id == uid, JobApplication.match_score.isnot(None)))
    )
    avg_score = score_result.scalar() or 0

    # Response rate
    total = sum(status_counts.values())
    responded = status_counts.get("interview", 0) + status_counts.get("offer", 0) + status_counts.get("rejected", 0)
    response_rate = round(responded / max(total, 1) * 100, 1)

    # Applications by source
    source_result = await db.execute(
        select(Job.source, func.count(JobApplication.id).label("count"))
        .join(JobApplication, JobApplication.job_id == Job.id)
        .where(JobApplication.user_id == uid)
        .group_by(Job.source)
    )
    by_source = [{"source": str(r[0]), "count": r[1]} for r in source_result.all()]

    return {
        "status_breakdown": {
            "applied": status_counts.get("applied", 0),
            "interview": status_counts.get("interview", 0),
            "offer": status_counts.get("offer", 0),
            "rejected": status_counts.get("rejected", 0),
            "pending": status_counts.get("pending", 0),
        },
        "total_applications": total,
        "response_rate": response_rate,
        "avg_match_score": round(avg_score * 100, 1),
        "daily_applications": daily_apps,
        "top_companies": top_companies,
        "by_source": by_source,
        "insights": _generate_insights(status_counts, response_rate, avg_score),
    }


def _generate_insights(status_counts: dict, response_rate: float, avg_score: float) -> list:
    insights = []
    total = sum(status_counts.values())

    if total == 0:
        insights.append({"type": "info", "message": "Start applying to jobs to see your analytics!"})
    if response_rate > 20:
        insights.append({"type": "success", "message": f"Great! Your {response_rate}% response rate is above average (15%)"})
    elif response_rate < 10 and total > 5:
        insights.append({"type": "warning", "message": "Low response rate. Try tailoring your resume for each application."})
    if avg_score > 0.7:
        insights.append({"type": "success", "message": "You're applying to well-matched jobs. Keep it up!"})
    if status_counts.get("interview", 0) > 0:
        insights.append({"type": "success", "message": f"You have {status_counts['interview']} interview(s)! Prepare well."})
    if status_counts.get("offer", 0) > 0:
        insights.append({"type": "success", "message": f"Congratulations! You have {status_counts['offer']} offer(s)!"})

    return insights
