"""
core/celery_app.py
Celery configuration for background job tasks.
"""
from celery import Celery
from celery.schedules import crontab
from core.config import settings

celery_app = Celery(
    "job_automation",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "services.job_collector",
        "services.application_service",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    # Retry failed tasks
    task_max_retries=3,
    task_default_retry_delay=60,
)

# Scheduled tasks
celery_app.conf.beat_schedule = {
    # Collect fresh jobs every 6 hours
    "collect-jobs-every-6h": {
        "task": "services.job_collector.collect_jobs_for_all_users",
        "schedule": crontab(minute=0, hour="*/6"),
    },
    # Run auto-apply for eligible users every 8 hours
    "auto-apply-every-8h": {
        "task": "services.application_service.run_auto_applications",
        "schedule": crontab(minute=30, hour="*/8"),
    },
}
