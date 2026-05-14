"""
main.py - v3 with resume tailoring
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
from api.routes.premium import router as premium_router
from api.routes.features import router as features_router
from api.routes.resume_tailor import router as resume_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Starting Job Automation System v3...")
    await create_tables()
    Path("uploads/resumes").mkdir(parents=True, exist_ok=True)
    Path("screenshots").mkdir(parents=True, exist_ok=True)
    logger.info("Ready!")
    yield
    logger.info("Shutting down...")


app = FastAPI(
    title=settings.APP_NAME,
    version="3.0.0",
    description="AI Job Application Automation System",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/screenshots", StaticFiles(directory="screenshots"), name="screenshots")

app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(jobs_router)
app.include_router(app_router)
app.include_router(dash_router)
app.include_router(premium_router)
app.include_router(features_router)
app.include_router(resume_router)


@app.get("/", tags=["Health"])
async def root():
    return {"name": settings.APP_NAME, "version": "3.0.0", "status": "running"}


@app.get("/health", tags=["Health"])
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
