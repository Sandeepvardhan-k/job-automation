#!/usr/bin/env python3
"""
quick_start.py
Run this script to verify your environment and start the system.
Usage: python quick_start.py
"""
import subprocess
import sys
import os
from pathlib import Path


def check(name, cmd, expected_substr=""):
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, shell=True)
        output = result.stdout + result.stderr
        ok = result.returncode == 0
        if expected_substr:
            ok = ok and expected_substr in output
        status = "✅" if ok else "❌"
        print(f"  {status} {name}")
        return ok
    except Exception as e:
        print(f"  ❌ {name}: {e}")
        return False


def main():
    print("\n" + "="*50)
    print("  AI Job Automation System — Quick Start")
    print("="*50 + "\n")

    print("📋 Checking prerequisites...")
    checks = [
        ("Python 3.11+",    "python --version", "3."),
        ("pip",             "pip --version",    "pip"),
        ("PostgreSQL",      "psql --version",   "psql"),
        ("Redis",           "redis-cli ping",   "PONG"),
    ]
    all_ok = all(check(*c) for c in checks)

    print("\n📦 Checking Python packages...")
    pkg_checks = [
        ("fastapi",     "python -c 'import fastapi'"),
        ("sqlalchemy",  "python -c 'import sqlalchemy'"),
        ("playwright",  "python -c 'import playwright'"),
        ("anthropic",   "python -c 'import anthropic'"),
        ("celery",      "python -c 'import celery'"),
    ]
    for name, cmd in pkg_checks:
        check(name, cmd)

    print("\n📁 Checking project files...")
    required_files = [
        "backend/main.py",
        "backend/.env",
        "backend/requirements.txt",
    ]
    for f in required_files:
        exists = Path(f).exists()
        print(f"  {'✅' if exists else '❌'} {f}")
        if not exists and f.endswith(".env"):
            print("     → Copy backend/.env.example to backend/.env and fill in your values")

    print("\n" + "-"*50)
    print("🚀 To start the system, open 4 terminals:\n")
    print("  Terminal 1 (API server):")
    print("    cd backend && uvicorn main:app --reload --port 8000\n")
    print("  Terminal 2 (Background workers):")
    print("    cd backend && celery -A core.celery_app worker --loglevel=info\n")
    print("  Terminal 3 (Job scheduler):")
    print("    cd backend && celery -A core.celery_app beat --loglevel=info\n")
    print("  Terminal 4 (Frontend - optional):")
    print("    cd frontend && npm install && npm run dev\n")
    print("-"*50)
    print("📖 API Docs: http://localhost:8000/docs")
    print("🖥️  Dashboard: http://localhost:5173")
    print("="*50 + "\n")


if __name__ == "__main__":
    main()
