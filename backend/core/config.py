from pydantic_settings import BaseSettings
from typing import List


class Settings(BaseSettings):
    APP_NAME: str = "Job Automation System"
    DEBUG: bool = False
    VERSION: str = "1.0.0"

    DATABASE_URL: str
    REDIS_URL: str = "redis://localhost:6379/0"

    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    GEMINI_API_KEY: str = ""
    ANTHROPIC_API_KEY: str = ""

    CORS_ORIGINS: List[str] = ["http://localhost:3000", "http://localhost:5173", "http://localhost:5174"]

    RAPIDAPI_KEY: str = ""
    ADZUNA_APP_ID: str = ""
    ADZUNA_APP_KEY: str = ""

    HEADLESS_BROWSER: bool = True
    MAX_CONCURRENT_APPLICATIONS: int = 3
    JOB_FRESHNESS_DAYS: int = 3

    model_config = {"env_file": ".env", "case_sensitive": True}


settings = Settings()