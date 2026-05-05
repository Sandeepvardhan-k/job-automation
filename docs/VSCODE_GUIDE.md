# Complete VS Code Setup Guide — Step by Step
## For Beginners: From Zero to Running System

---

## PART 1: Install Everything

### 1.1 Install Python 3.11+
1. Go to https://python.org/downloads
2. Download Python 3.11 or higher
3. **Windows**: Check "Add Python to PATH" during install
4. Verify: open terminal, type `python --version`

### 1.2 Install VS Code
1. Go to https://code.visualstudio.com
2. Download and install for your OS
3. Open VS Code

### 1.3 Install VS Code Extensions
Press `Ctrl+Shift+X` (or `Cmd+Shift+X` on Mac), search and install:
- **Python** (by Microsoft) — required
- **Pylance** — better autocomplete
- **REST Client** (by Huachao Mao) — for testing APIs
- **GitLens** — optional but useful

### 1.4 Install PostgreSQL
- **Windows**: https://www.postgresql.org/download/windows/
- **Mac**: `brew install postgresql@15` (needs Homebrew)
- **Linux**: `sudo apt install postgresql postgresql-contrib`

After install, start it:
- Windows: It starts automatically as a service
- Mac/Linux: `sudo service postgresql start`

### 1.5 Install Redis
- **Windows**: Use WSL2 or download from https://github.com/tporadowski/redis/releases
- **Mac**: `brew install redis && brew services start redis`
- **Linux**: `sudo apt install redis-server && sudo service redis start`

Test: `redis-cli ping` → should say `PONG`

---

## PART 2: Set Up the Project in VS Code

### 2.1 Open the Project
1. Open VS Code
2. File → Open Folder → select the `job_automation` folder
3. VS Code will detect it's a Python project

### 2.2 Create Virtual Environment
Press `` Ctrl+` `` to open the integrated terminal, then:

```bash
# Windows
python -m venv venv
venv\Scripts\activate

# Mac/Linux
python3 -m venv venv
source venv/bin/activate
```

You should see `(venv)` at the start of your terminal prompt.

### 2.3 Select Python Interpreter in VS Code
1. Press `Ctrl+Shift+P`
2. Type "Python: Select Interpreter"
3. Choose the one from `./venv/...`

### 2.4 Install Python Packages
```bash
cd backend
pip install -r requirements.txt
```

This takes 3-5 minutes. It installs FastAPI, SQLAlchemy, Playwright, etc.

### 2.5 Install Playwright Browsers
```bash
playwright install chromium
```

This downloads Chrome for automation. About 200MB.

---

## PART 3: Configure the Database

### 3.1 Create the Database
```bash
# Connect to PostgreSQL
psql -U postgres

# Inside psql:
CREATE DATABASE jobautomation;
CREATE USER jobuser WITH PASSWORD 'yourpassword';
GRANT ALL PRIVILEGES ON DATABASE jobautomation TO jobuser;
\q
```

### 3.2 Create Your .env File
In the `backend/` folder, copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Open `.env` in VS Code and fill in:
```
DATABASE_URL=postgresql+asyncpg://jobuser:yourpassword@localhost:5432/jobautomation
REDIS_URL=redis://localhost:6379/0
SECRET_KEY=generate-a-random-64-character-string-here
ANTHROPIC_API_KEY=sk-ant-api03-your-key-here
```

**Get your Anthropic API key**: https://console.anthropic.com

**Generate SECRET_KEY** (run in Python):
```python
import secrets
print(secrets.token_hex(32))
```

**Optional — Adzuna API** (free, for job listings):
1. Register at https://developer.adzuna.com
2. Get App ID and App Key
3. Add to .env:
```
ADZUNA_APP_ID=your-app-id
ADZUNA_APP_KEY=your-app-key
```

---

## PART 4: Run the System

### Option A: Use VS Code Launch Configs (Easiest)
1. Open the Run panel: `Ctrl+Shift+D`
2. Select **"Full System"** from the dropdown
3. Press the green Play button ▶

This starts all three servers at once.

### Option B: Manual Terminals (Recommended for debugging)

Open 3 separate terminals in VS Code (`Ctrl+Shift+5` to split):

**Terminal 1 — API Server:**
```bash
cd backend
source venv/bin/activate   # or venv\Scripts\activate on Windows
uvicorn main:app --reload --port 8000
```

**Terminal 2 — Background Worker:**
```bash
cd backend
source venv/bin/activate
celery -A core.celery_app worker --loglevel=info
```

**Terminal 3 — Job Scheduler:**
```bash
cd backend
source venv/bin/activate
celery -A core.celery_app beat --loglevel=info
```

---

## PART 5: Test the System

### 5.1 Open API Docs
Go to: http://localhost:8000/docs

This is the interactive Swagger UI — you can test every API endpoint here.

### 5.2 Use the REST Client (api_tests.http)
1. Open `api_tests.http` in VS Code
2. Click "Send Request" above any `###` block
3. Follow the workflow in order:
   - Register → Login → Update Profile → Set Preferences → Collect Jobs → Apply

### 5.3 Step-by-Step Workflow

**Step 1: Register**
Click "Send Request" on the `POST /auth/register` block.
Copy the `access_token` from the response.

**Step 2: Set Token**
In `api_tests.http`, replace `YOUR_TOKEN_HERE` with your token.

**Step 3: Update Profile**
Run `PUT /profile/` with your real details.

**Step 4: Set Preferences**
Run `PUT /profile/preferences` with your desired roles and locations.

**Step 5: Collect Jobs**
Run `POST /jobs/collect` — this starts background job collection.
Wait 30-60 seconds, then check `GET /jobs/matched`.

**Step 6: Apply**
Run `POST /applications/submit` with a `job_id` from the matched jobs.
The browser will open (or run headlessly), fill the form, and pause for review.

**Step 7: Track**
Run `GET /dashboard/stats` to see your application analytics.

---

## PART 6: Common Errors and Fixes

| Error | Fix |
|-------|-----|
| `ModuleNotFoundError` | Run `pip install -r requirements.txt` with venv active |
| `Connection refused (PostgreSQL)` | Start PostgreSQL: `sudo service postgresql start` |
| `Connection refused (Redis)` | Start Redis: `sudo service redis start` |
| `ANTHROPIC_API_KEY not set` | Add your key to `backend/.env` |
| `playwright: executable not found` | Run `playwright install chromium` |
| `asyncpg: could not connect` | Check DATABASE_URL in .env matches your PostgreSQL credentials |
| `422 Unprocessable Entity` | Check your JSON request body matches the schema |
| `401 Unauthorized` | Add `Authorization: Bearer YOUR_TOKEN` header |

---

## PART 7: Customize for Your Needs

### Change Job Sources
Edit `backend/services/job_collector.py`:
- Add new `fetch_*` functions for other job portals
- Register them in `collect_jobs_for_user()`

### Adjust AI Matching
Edit `backend/services/ai_matcher.py`:
- Change the weight coefficients in `score_job_for_user()`
- Add new scoring dimensions

### Customize AI Answers
Edit `backend/ai/llm_service.py`:
- Modify the prompts in `generate_answer()` and `generate_cover_letter()`
- Adjust `max_words` limits

### Add More Job Portals
1. Create a `fetch_yourportal_jobs()` function in `job_collector.py`
2. Add the portal name to `JobSource` enum in `models/models.py`
3. Register it in the `collect_jobs_for_user()` function

### Enable Full Auto-Apply
In your preferences:
```json
{
  "auto_apply_enabled": true,
  "max_daily_applications": 5
}
```

Then set `HEADLESS_BROWSER=true` in `.env`.
The Celery beat scheduler will auto-apply every 8 hours.

---

## PART 8: Production Deployment

For production (AWS/GCP/Azure):

1. **Use Docker**:
```bash
docker-compose up -d
```

2. **Set environment variables** securely (AWS Secrets Manager, etc.)

3. **Use a managed database** (AWS RDS PostgreSQL)

4. **Use managed Redis** (AWS ElastiCache)

5. **Add HTTPS** via a reverse proxy (nginx + certbot)

6. **Monitor with** Sentry or Datadog

---

## File Quick Reference

| File | Purpose |
|------|---------|
| `backend/main.py` | FastAPI app, start here |
| `backend/core/config.py` | All settings from .env |
| `backend/models/models.py` | Database table definitions |
| `backend/services/job_collector.py` | Fetches jobs from portals |
| `backend/services/ai_matcher.py` | AI job scoring/ranking |
| `backend/ai/llm_service.py` | Claude API for answer generation |
| `backend/automation/browser_engine.py` | Playwright browser control |
| `backend/automation/form_filler.py` | Auto-fills application forms |
| `backend/services/application_service.py` | Full application pipeline |
| `api_tests.http` | Test all API endpoints |
| `docs/schema.sql` | Database schema reference |
