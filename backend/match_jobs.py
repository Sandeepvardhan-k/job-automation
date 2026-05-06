import asyncio
from core.database import AsyncSessionLocal
from services.ai_matcher import rank_jobs_for_user

async def run():
    async with AsyncSessionLocal() as db:
        results = await rank_jobs_for_user(1, db, top_n=50)
        print(f"Matched {len(results)} jobs!")
        for r in results[:5]:
            job = r["job"]
            score = r["score"]
            print(f"  - {job.title} at {job.company} - score: {score}")

asyncio.run(run())