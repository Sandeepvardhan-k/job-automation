@echo off
echo Starting JobBot AI...
start "Backend" cmd /k "cd /d C:\Users\adith\Downloads\job_automation\backend && ..\venv\Scripts\activate && python -m uvicorn main:app --reload --port 8000"
timeout /t 3
start "Frontend" cmd /k "cd /d C:\Users\adith\Downloads\job_automation\frontend && npm run dev"
timeout /t 3
start http://localhost:5174
echo JobBot is starting! Browser will open automatically.