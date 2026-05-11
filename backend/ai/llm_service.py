"""
ai/llm_service.py
Google Gemini API integration (free tier) for generating
personalized answers, cover letters, and job analysis.
"""
import httpx
import json
from typing import Optional, List, Dict
from loguru import logger
from tenacity import retry, stop_after_attempt, wait_exponential
from core.config import settings

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"


async def _call_gemini(prompt: str, max_tokens: int = 800) -> str:
    """Make a call to Gemini API."""
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.post(
            f"{GEMINI_URL}?key={settings.GEMINI_API_KEY}",
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "maxOutputTokens": max_tokens,
                    "temperature": 0.7,
                }
            }
        )
        response.raise_for_status()
        data = response.json()
        return data["candidates"][0]["content"]["parts"][0]["text"].strip()


@retry(stop=stop_after_attempt(3), wait=wait_exponential(min=2, max=10))
async def generate_answer(
    question: str,
    job_title: str,
    company: str,
    job_description: str,
    user_profile: Dict,
    max_words: int = 150,
) -> str:
    profile_summary = _build_profile_summary(user_profile)
    prompt = f"""You are helping a job applicant answer a question.

JOB: {job_title} at {company}
DESCRIPTION: {job_description[:500]}

APPLICANT PROFILE:
{profile_summary}

QUESTION: "{question}"

Write a concise, honest answer in first person. Max {max_words} words.
Tailored to this specific role. No generic phrases.
Return ONLY the answer text."""
    return await _call_gemini(prompt, max_tokens=300)


@retry(stop=stop_after_attempt(3), wait=wait_exponential(min=2, max=10))
async def generate_cover_letter(
    job_title: str,
    company: str,
    job_description: str,
    user_profile: Dict,
) -> str:
    profile_summary = _build_profile_summary(user_profile)
    prompt = f"""Write a professional cover letter body for this job.

JOB: {job_title} at {company}
DESCRIPTION: {job_description[:800]}

APPLICANT:
{profile_summary}

Write 3 paragraphs, 200-250 words total.
Specific and concrete. Professional tone.
Return ONLY the letter body, no headers."""
    return await _call_gemini(prompt, max_tokens=500)


@retry(stop=stop_after_attempt(3), wait=wait_exponential(min=2, max=10))
async def analyze_job_requirements(job_description: str) -> Dict:
    prompt = f"""Analyze this job description and return JSON only.

JOB DESCRIPTION: {job_description[:1500]}

Return this exact JSON structure:
{{
  "required_skills": ["skill1", "skill2"],
  "preferred_skills": ["skill3"],
  "experience_years": 3,
  "experience_level": "mid",
  "education_required": "Bachelor's",
  "job_type": "full-time",
  "remote_friendly": true
}}

Return ONLY valid JSON, nothing else."""
    text = await _call_gemini(prompt, max_tokens=300)
    text = text.replace("```json", "").replace("```", "").strip()
    try:
        return json.loads(text)
    except Exception:
        return {}


@retry(stop=stop_after_attempt(3), wait=wait_exponential(min=2, max=10))
async def detect_form_field_intent(field_label: str, field_context: str) -> str:
    prompt = f"""A job application form has this field:
Label: "{field_label}"
Context: "{field_context}"

What type of info does this field need? Return ONE value from:
full_name, first_name, last_name, email, phone, location,
linkedin_url, github_url, resume_file, cover_letter,
years_experience, current_title, current_company,
education_degree, salary_expectation, work_authorization, OTHER

Return ONLY the field key, nothing else."""
    result = await _call_gemini(prompt, max_tokens=20)
    return result.strip().lower()


async def batch_generate_answers(
    questions: List[str],
    job_title: str,
    company: str,
    job_description: str,
    user_profile: Dict,
) -> Dict[str, str]:
    answers = {}
    for question in questions:
        try:
            answers[question] = await generate_answer(
                question, job_title, company, job_description, user_profile
            )
        except Exception as e:
            logger.error(f"Answer generation failed: {e}")
            answers[question] = ""
    return answers


def _build_profile_summary(profile: Dict) -> str:
    lines = []
    if profile.get("full_name"):
        lines.append(f"Name: {profile['full_name']}")
    if profile.get("headline"):
        lines.append(f"Role: {profile['headline']}")
    if profile.get("years_experience"):
        lines.append(f"Experience: {profile['years_experience']} years")
    if profile.get("skills"):
        lines.append(f"Skills: {', '.join(profile['skills'][:12])}")
    if profile.get("summary"):
        lines.append(f"Summary: {profile['summary'][:300]}")
    experience = profile.get("experience", [])
    for exp in experience[:2]:
        if isinstance(exp, dict):
            lines.append(f"- {exp.get('title')} at {exp.get('company')}")
    return "\n".join(lines)