"""
api/routes/profile.py
User profile management including resume upload.
"""
import aiofiles
import os
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from core.database import get_db
from core.security import get_current_user
from models.models import User, UserProfile, JobPreferences, Resume
from schemas.schemas import ProfileUpdateRequest, ProfileResponse, PreferencesRequest

router = APIRouter(prefix="/profile", tags=["Profile"])

UPLOADS_DIR = Path("uploads/resumes")
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
ALLOWED_TYPES = {"application/pdf", "application/msword",
                  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}


@router.get("/", response_model=ProfileResponse)
async def get_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(UserProfile).where(UserProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Profile not found")
    return profile


@router.put("/", response_model=ProfileResponse)
async def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create or update user profile."""
    result = await db.execute(
        select(UserProfile).where(UserProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()

    update_data = payload.model_dump(exclude_none=True)

    if profile:
        for key, val in update_data.items():
            setattr(profile, key, val)
    else:
        profile = UserProfile(user_id=current_user.id, **update_data)
        db.add(profile)

    await db.commit()
    await db.refresh(profile)
    return profile


@router.post("/resume")
async def upload_resume(
    file: UploadFile = File(...),
    set_as_primary: bool = True,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload and store a resume file."""
    if file.content_type not in ALLOWED_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Only PDF and Word documents allowed"
        )

    # Save file
    filename = f"user_{current_user.id}_{file.filename}"
    file_path = UPLOADS_DIR / filename

    async with aiofiles.open(file_path, "wb") as f:
        content = await file.read()
        await f.write(content)

    # Parse text content for AI matching
    parsed_text = ""
    if file.content_type == "application/pdf":
        try:
            import fitz  # PyMuPDF
            doc = fitz.open(str(file_path))
            parsed_text = "\n".join(page.get_text() for page in doc)
            doc.close()
        except Exception:
            pass

    # Unset existing primary if needed
    if set_as_primary:
        existing_result = await db.execute(
            select(Resume).where(Resume.user_id == current_user.id)
        )
        for r in existing_result.scalars().all():
            r.is_primary = False

    resume = Resume(
        user_id=current_user.id,
        filename=file.filename,
        file_path=str(file_path),
        is_primary=set_as_primary,
        parsed_text=parsed_text[:10000] if parsed_text else None,
    )
    db.add(resume)
    await db.commit()
    await db.refresh(resume)

    return {
        "message": "Resume uploaded successfully",
        "resume_id": resume.id,
        "filename": resume.filename,
        "is_primary": resume.is_primary,
    }


@router.get("/resumes")
async def list_resumes(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Resume).where(Resume.user_id == current_user.id)
    )
    resumes = result.scalars().all()
    return [
        {"id": r.id, "filename": r.filename, "is_primary": r.is_primary, "created_at": r.created_at}
        for r in resumes
    ]


@router.get("/preferences")
async def get_preferences(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobPreferences).where(JobPreferences.user_id == current_user.id)
    )
    prefs = result.scalar_one_or_none()
    if not prefs:
        raise HTTPException(status_code=404, detail="Preferences not found")
    return prefs


@router.put("/preferences")
async def update_preferences(
    payload: PreferencesRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(JobPreferences).where(JobPreferences.user_id == current_user.id)
    )
    prefs = result.scalar_one_or_none()

    update_data = payload.model_dump()
    if prefs:
        for key, val in update_data.items():
            setattr(prefs, key, val)
    else:
        prefs = JobPreferences(user_id=current_user.id, **update_data)
        db.add(prefs)

    await db.commit()
    return {"message": "Preferences updated"}
