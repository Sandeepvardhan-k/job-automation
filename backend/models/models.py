"""
models/models.py
All SQLAlchemy ORM models for the job automation system.
"""
from datetime import datetime
from typing import Optional, List
from sqlalchemy import (
    String, Integer, Float, Boolean, DateTime, Text, JSON,
    ForeignKey, Enum as SAEnum, func
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from core.database import Base
import enum


class ApplicationStatus(str, enum.Enum):
    PENDING = "pending"
    APPLIED = "applied"
    UNDER_REVIEW = "under_review"
    INTERVIEW = "interview"
    OFFER = "offer"
    REJECTED = "rejected"
    WITHDRAWN = "withdrawn"


class JobSource(str, enum.Enum):
    LINKEDIN = "linkedin"
    INDEED = "indeed"
    NAUKRI = "naukri"
    GLASSDOOR = "glassdoor"
    COMPANY_SITE = "company_site"
    ADZUNA = "adzuna"
    OTHER = "other"


# ────────────────────────────────────────────────────────────
# User & Profile
# ────────────────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    profile: Mapped[Optional["UserProfile"]] = relationship(back_populates="user", uselist=False)
    preferences: Mapped[Optional["JobPreferences"]] = relationship(back_populates="user", uselist=False)
    applications: Mapped[List["JobApplication"]] = relationship(back_populates="user")
    resumes: Mapped[List["Resume"]] = relationship(back_populates="user")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, nullable=False)
    phone: Mapped[Optional[str]] = mapped_column(String(20))
    location: Mapped[Optional[str]] = mapped_column(String(200))
    linkedin_url: Mapped[Optional[str]] = mapped_column(String(500))
    github_url: Mapped[Optional[str]] = mapped_column(String(500))
    portfolio_url: Mapped[Optional[str]] = mapped_column(String(500))
    headline: Mapped[Optional[str]] = mapped_column(String(300))
    summary: Mapped[Optional[str]] = mapped_column(Text)
    years_experience: Mapped[Optional[float]] = mapped_column(Float)
    # Stored as JSON arrays/objects for flexibility
    education: Mapped[Optional[dict]] = mapped_column(JSON, default=list)  # [{degree, school, year}]
    experience: Mapped[Optional[dict]] = mapped_column(JSON, default=list)  # [{title, company, duration, desc}]
    skills: Mapped[Optional[dict]] = mapped_column(JSON, default=list)      # ["Python", "FastAPI", ...]
    certifications: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    languages: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    user: Mapped["User"] = relationship(back_populates="profile")


class Resume(Base):
    __tablename__ = "resumes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    filename: Mapped[str] = mapped_column(String(255))
    file_path: Mapped[str] = mapped_column(String(500))
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False)
    parsed_text: Mapped[Optional[str]] = mapped_column(Text)   # Extracted text for AI
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    user: Mapped["User"] = relationship(back_populates="resumes")


# ────────────────────────────────────────────────────────────
# Job Preferences
# ────────────────────────────────────────────────────────────

class JobPreferences(Base):
    __tablename__ = "job_preferences"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    desired_roles: Mapped[Optional[dict]] = mapped_column(JSON, default=list)    # ["Software Engineer"]
    desired_locations: Mapped[Optional[dict]] = mapped_column(JSON, default=list) # ["Hyderabad", "Remote"]
    min_salary: Mapped[Optional[int]] = mapped_column(Integer)
    max_salary: Mapped[Optional[int]] = mapped_column(Integer)
    job_types: Mapped[Optional[dict]] = mapped_column(JSON, default=list)         # ["full-time", "remote"]
    excluded_companies: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    min_match_score: Mapped[float] = mapped_column(Float, default=0.65)
    auto_apply_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    max_daily_applications: Mapped[int] = mapped_column(Integer, default=10)
    sources: Mapped[Optional[dict]] = mapped_column(JSON, default=list)  # job portals to search
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())

    user: Mapped["User"] = relationship(back_populates="preferences")


# ────────────────────────────────────────────────────────────
# Jobs
# ────────────────────────────────────────────────────────────

class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    external_id: Mapped[str] = mapped_column(String(500), unique=True, index=True)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    company: Mapped[str] = mapped_column(String(200), nullable=False)
    location: Mapped[Optional[str]] = mapped_column(String(200))
    description: Mapped[Optional[str]] = mapped_column(Text)
    requirements: Mapped[Optional[str]] = mapped_column(Text)
    salary_min: Mapped[Optional[int]] = mapped_column(Integer)
    salary_max: Mapped[Optional[int]] = mapped_column(Integer)
    job_type: Mapped[Optional[str]] = mapped_column(String(50))   # full-time, remote, hybrid
    experience_level: Mapped[Optional[str]] = mapped_column(String(50))
    skills_required: Mapped[Optional[dict]] = mapped_column(JSON, default=list)
    apply_url: Mapped[str] = mapped_column(String(1000), nullable=False)
    source: Mapped[str] = mapped_column(SAEnum(JobSource), default=JobSource.OTHER)
    posted_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    collected_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    raw_data: Mapped[Optional[dict]] = mapped_column(JSON)

    applications: Mapped[List["JobApplication"]] = relationship(back_populates="job")
    match_scores: Mapped[List["JobMatchScore"]] = relationship(back_populates="job")


class JobMatchScore(Base):
    __tablename__ = "job_match_scores"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False)
    score: Mapped[float] = mapped_column(Float)
    skill_match: Mapped[float] = mapped_column(Float, default=0.0)
    title_match: Mapped[float] = mapped_column(Float, default=0.0)
    location_match: Mapped[float] = mapped_column(Float, default=0.0)
    explanation: Mapped[Optional[str]] = mapped_column(Text)
    calculated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    job: Mapped["Job"] = relationship(back_populates="match_scores")


# ────────────────────────────────────────────────────────────
# Applications
# ────────────────────────────────────────────────────────────

class JobApplication(Base):
    __tablename__ = "job_applications"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), nullable=False)
    status: Mapped[str] = mapped_column(SAEnum(ApplicationStatus), default=ApplicationStatus.PENDING)
    match_score: Mapped[Optional[float]] = mapped_column(Float)
    applied_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    last_updated: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())
    cover_letter: Mapped[Optional[str]] = mapped_column(Text)
    ai_answers: Mapped[Optional[dict]] = mapped_column(JSON)  # {question: answer}
    screenshot_path: Mapped[Optional[str]] = mapped_column(String(500))
    notes: Mapped[Optional[str]] = mapped_column(Text)
    interview_date: Mapped[Optional[datetime]] = mapped_column(DateTime)
    is_auto_applied: Mapped[bool] = mapped_column(Boolean, default=False)

    user: Mapped["User"] = relationship(back_populates="applications")
    job: Mapped["Job"] = relationship(back_populates="applications")
