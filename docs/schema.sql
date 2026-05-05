-- ============================================================
-- AI Job Automation System — Complete Database Schema
-- Run with: psql -U postgres -d jobautomation -f schema.sql
-- Or use Alembic migrations (recommended)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Users ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    email           VARCHAR(255) UNIQUE NOT NULL,
    hashed_password VARCHAR(255) NOT NULL,
    full_name       VARCHAR(200) NOT NULL,
    is_active       BOOLEAN DEFAULT TRUE,
    is_verified     BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users(email);

-- ── User Profiles ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_profiles (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    phone           VARCHAR(20),
    location        VARCHAR(200),
    linkedin_url    VARCHAR(500),
    github_url      VARCHAR(500),
    portfolio_url   VARCHAR(500),
    headline        VARCHAR(300),
    summary         TEXT,
    years_experience FLOAT,
    education       JSONB DEFAULT '[]',    -- [{degree, institution, year, gpa}]
    experience      JSONB DEFAULT '[]',    -- [{title, company, start_date, end_date, description}]
    skills          JSONB DEFAULT '[]',    -- ["Python", "FastAPI", ...]
    certifications  JSONB DEFAULT '[]',
    languages       JSONB DEFAULT '[]',
    updated_at      TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ── Resumes ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS resumes (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER REFERENCES users(id) ON DELETE CASCADE,
    filename    VARCHAR(255) NOT NULL,
    file_path   VARCHAR(500) NOT NULL,
    is_primary  BOOLEAN DEFAULT FALSE,
    parsed_text TEXT,
    created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ── Job Preferences ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_preferences (
    id                      SERIAL PRIMARY KEY,
    user_id                 INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    desired_roles           JSONB DEFAULT '[]',
    desired_locations       JSONB DEFAULT '[]',
    min_salary              INTEGER,
    max_salary              INTEGER,
    job_types               JSONB DEFAULT '["full-time"]',
    excluded_companies      JSONB DEFAULT '[]',
    min_match_score         FLOAT DEFAULT 0.65,
    auto_apply_enabled      BOOLEAN DEFAULT FALSE,
    max_daily_applications  INTEGER DEFAULT 10,
    sources                 JSONB DEFAULT '["adzuna", "indeed"]',
    updated_at              TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- ── Jobs ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS jobs (
    id               SERIAL PRIMARY KEY,
    external_id      VARCHAR(500) UNIQUE NOT NULL,  -- MD5 hash for dedup
    title            VARCHAR(300) NOT NULL,
    company          VARCHAR(200) NOT NULL,
    location         VARCHAR(200),
    description      TEXT,
    requirements     TEXT,
    salary_min       INTEGER,
    salary_max       INTEGER,
    job_type         VARCHAR(50),
    experience_level VARCHAR(50),
    skills_required  JSONB DEFAULT '[]',
    apply_url        VARCHAR(1000) NOT NULL,
    source           VARCHAR(50) DEFAULT 'other',
    posted_at        TIMESTAMP WITH TIME ZONE,
    collected_at     TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    is_active        BOOLEAN DEFAULT TRUE,
    raw_data         JSONB
);

CREATE INDEX idx_jobs_external_id  ON jobs(external_id);
CREATE INDEX idx_jobs_collected_at ON jobs(collected_at);
CREATE INDEX idx_jobs_source       ON jobs(source);
CREATE INDEX idx_jobs_posted_at    ON jobs(posted_at);

-- ── Job Match Scores ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_match_scores (
    id             SERIAL PRIMARY KEY,
    user_id        INTEGER REFERENCES users(id) ON DELETE CASCADE,
    job_id         INTEGER REFERENCES jobs(id) ON DELETE CASCADE,
    score          FLOAT NOT NULL,
    skill_match    FLOAT DEFAULT 0,
    title_match    FLOAT DEFAULT 0,
    location_match FLOAT DEFAULT 0,
    explanation    TEXT,
    calculated_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, job_id)
);

CREATE INDEX idx_match_scores_user ON job_match_scores(user_id, score DESC);

-- ── Job Applications ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS job_applications (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER REFERENCES users(id) ON DELETE CASCADE,
    job_id          INTEGER REFERENCES jobs(id),
    status          VARCHAR(50) DEFAULT 'pending',
    -- Values: pending, applied, under_review, interview, offer, rejected, withdrawn
    match_score     FLOAT,
    applied_at      TIMESTAMP WITH TIME ZONE,
    last_updated    TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    cover_letter    TEXT,
    ai_answers      JSONB,  -- {question: answer}
    screenshot_path VARCHAR(500),
    notes           TEXT,
    interview_date  TIMESTAMP WITH TIME ZONE,
    is_auto_applied BOOLEAN DEFAULT FALSE
);

CREATE INDEX idx_applications_user   ON job_applications(user_id);
CREATE INDEX idx_applications_status ON job_applications(status);
CREATE INDEX idx_applications_date   ON job_applications(applied_at);

-- ── Helpful views ────────────────────────────────────────────

-- User application summary
CREATE OR REPLACE VIEW user_application_summary AS
SELECT
    u.id AS user_id,
    u.full_name,
    COUNT(a.id)                                           AS total_applications,
    COUNT(CASE WHEN a.status = 'applied'    THEN 1 END)  AS applied,
    COUNT(CASE WHEN a.status = 'interview'  THEN 1 END)  AS interviews,
    COUNT(CASE WHEN a.status = 'offer'      THEN 1 END)  AS offers,
    COUNT(CASE WHEN a.status = 'rejected'   THEN 1 END)  AS rejected,
    ROUND(
        COUNT(CASE WHEN a.status IN ('interview','offer','rejected') THEN 1 END)::numeric
        / NULLIF(COUNT(CASE WHEN a.status = 'applied' THEN 1 END), 0) * 100, 1
    ) AS response_rate_pct
FROM users u
LEFT JOIN job_applications a ON a.user_id = u.id
GROUP BY u.id, u.full_name;

-- Recent jobs with match score for a user (parameterized via app)
CREATE OR REPLACE VIEW recent_matched_jobs AS
SELECT
    j.id, j.title, j.company, j.location, j.apply_url,
    j.source, j.posted_at, j.salary_min, j.salary_max,
    ms.user_id, ms.score, ms.skill_match, ms.explanation
FROM jobs j
JOIN job_match_scores ms ON ms.job_id = j.id
WHERE j.is_active = TRUE
  AND j.collected_at >= NOW() - INTERVAL '3 days'
ORDER BY ms.score DESC;
