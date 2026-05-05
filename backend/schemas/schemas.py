"""
schemas/schemas.py
Pydantic v2 schemas for API request/response validation.
"""
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional, List, Dict, Any
from datetime import datetime
from models.models import ApplicationStatus, JobSource


# ────────────────────────────────────────────────────────────
# Auth
# ────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=100)
    full_name: str = Field(min_length=2, max_length=200)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: int
    full_name: str


# ────────────────────────────────────────────────────────────
# User Profile
# ────────────────────────────────────────────────────────────

class EducationItem(BaseModel):
    degree: str
    institution: str
    field: Optional[str] = None
    year: Optional[int] = None
    gpa: Optional[float] = None


class ExperienceItem(BaseModel):
    title: str
    company: str
    location: Optional[str] = None
    start_date: str
    end_date: Optional[str] = "Present"
    description: Optional[str] = None
    achievements: Optional[List[str]] = []


class ProfileUpdateRequest(BaseModel):
    phone: Optional[str] = None
    location: Optional[str] = None
    linkedin_url: Optional[str] = None
    github_url: Optional[str] = None
    portfolio_url: Optional[str] = None
    headline: Optional[str] = None
    summary: Optional[str] = None
    years_experience: Optional[float] = None
    education: Optional[List[EducationItem]] = []
    experience: Optional[List[ExperienceItem]] = []
    skills: Optional[List[str]] = []
    certifications: Optional[List[str]] = []
    languages: Optional[List[str]] = []


class ProfileResponse(ProfileUpdateRequest):
    id: int
    user_id: int
    updated_at: datetime

    class Config:
        from_attributes = True


# ────────────────────────────────────────────────────────────
# Job Preferences
# ────────────────────────────────────────────────────────────

class PreferencesRequest(BaseModel):
    desired_roles: List[str] = []
    desired_locations: List[str] = []
    min_salary: Optional[int] = None
    max_salary: Optional[int] = None
    job_types: List[str] = ["full-time"]
    excluded_companies: List[str] = []
    min_match_score: float = Field(default=0.65, ge=0.0, le=1.0)
    auto_apply_enabled: bool = False
    max_daily_applications: int = Field(default=10, ge=1, le=50)
    sources: List[str] = ["linkedin", "indeed", "naukri"]


# ────────────────────────────────────────────────────────────
# Jobs
# ────────────────────────────────────────────────────────────

class JobResponse(BaseModel):
    id: int
    title: str
    company: str
    location: Optional[str]
    description: Optional[str]
    salary_min: Optional[int]
    salary_max: Optional[int]
    job_type: Optional[str]
    experience_level: Optional[str]
    skills_required: Optional[List[str]]
    apply_url: str
    source: str
    posted_at: Optional[datetime]
    match_score: Optional[float] = None
    skill_match: Optional[float] = None

    class Config:
        from_attributes = True


class JobCollectionRequest(BaseModel):
    force_refresh: bool = False
    sources: Optional[List[str]] = None   # Override user preferences


# ────────────────────────────────────────────────────────────
# Applications
# ────────────────────────────────────────────────────────────

class ApplicationSubmitRequest(BaseModel):
    job_id: int
    mode: str = Field(default="semi-auto", pattern="^(semi-auto|full-auto)$")
    custom_cover_letter: Optional[str] = None


class ApplicationStatusUpdate(BaseModel):
    status: ApplicationStatus
    notes: Optional[str] = None
    interview_date: Optional[datetime] = None


class ApplicationResponse(BaseModel):
    id: int
    job_id: int
    status: str
    match_score: Optional[float]
    applied_at: Optional[datetime]
    last_updated: datetime
    cover_letter: Optional[str]
    notes: Optional[str]
    interview_date: Optional[datetime]
    is_auto_applied: bool
    job: Optional[JobResponse] = None

    class Config:
        from_attributes = True


# ────────────────────────────────────────────────────────────
# Dashboard Analytics
# ────────────────────────────────────────────────────────────

class DashboardStats(BaseModel):
    total_applications: int
    applied: int
    interview: int
    offer: int
    rejected: int
    pending: int
    response_rate: float
    interview_rate: float
    offer_rate: float
    jobs_collected_today: int
    top_matched_jobs: List[JobResponse]
    recent_applications: List[ApplicationResponse]
    applications_by_day: List[Dict[str, Any]]   # [{date, count}]
    top_companies: List[Dict[str, Any]]          # [{company, count}]
