"""
main.py
FastAPI application entry point.
Run with: uvicorn main:app --reload --port 8000
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
from loguru import logger
from pathlib import Path

from core.config import settings
from core.database import create_tables
from api.routes.auth import router as auth_router
from api.routes.profile import router as profile_router
from api.routes.jobs import router as jobs_router
from api.routes.applications import app_router, dash_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application startup and shutdown."""
    logger.info("Starting Job Automation System...")
    await create_tables()
    # Ensure upload directories exist
    Path("uploads/resumes").mkdir(parents=True, exist_ok=True)
    Path("screenshots").mkdir(parents=True, exist_ok=True)
    logger.info("Ready!")
    yield
    logger.info("Shutting down...")


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="""
    ## AI Job Application Automation System

    Automate your job search with AI-powered matching and application submission.

    ### Features
    - 🔐 Secure user authentication (JWT)
    - 📋 Profile & resume management
    - 🔍 Job collection from multiple portals (last 2-3 days only)
    - 🤖 AI matching with relevance scoring
    - ✍️ Auto form-fill with browser automation
    - 📊 Application tracking dashboard
    """,
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static files (screenshots)
app.mount("/screenshots", StaticFiles(directory="screenshots"), name="screenshots")

# Routes
app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(jobs_router)
app.include_router(app_router)
app.include_router(dash_router)


@app.get("/", tags=["Health"])
async def root():
    return {
        "name": settings.APP_NAME,
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
