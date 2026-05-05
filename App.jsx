// frontend/src/App.jsx
// Main dashboard application for the Job Automation System

import { useState, useEffect } from "react";

const API_BASE = "http://localhost:8000";

// ── API helpers ──────────────────────────────────────────────
const api = {
  async request(path, options = {}) {
    const token = localStorage.getItem("token");
    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
    if (!res.ok) throw new Error((await res.json())?.detail || res.statusText);
    return res.json();
  },
  get: (path) => api.request(path),
  post: (path, body) => api.request(path, { method: "POST", body: JSON.stringify(body) }),
  put: (path, body) => api.request(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: (path, body) => api.request(path, { method: "PATCH", body: JSON.stringify(body) }),
};

// ── Stat Card ─────────────────────────────────────────────────
function StatCard({ label, value, color = "#6366f1", sub }) {
  return (
    <div style={{
      background: "#fff", borderRadius: 12, padding: "1rem 1.25rem",
      border: "1px solid #e5e7eb", minWidth: 120,
    }}>
      <p style={{ margin: 0, fontSize: 12, color: "#6b7280", fontWeight: 500, textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</p>
      <p style={{ margin: "4px 0 0", fontSize: 28, fontWeight: 700, color }}>{value}</p>
      {sub && <p style={{ margin: "2px 0 0", fontSize: 12, color: "#9ca3af" }}>{sub}</p>}
    </div>
  );
}

// ── Job Card ──────────────────────────────────────────────────
function JobCard({ job, onApply, applying }) {
  const scoreColor = job.match_score >= 0.8 ? "#10b981" : job.match_score >= 0.6 ? "#f59e0b" : "#6b7280";
  return (
    <div style={{
      background: "#fff", borderRadius: 12, padding: "1rem 1.25rem",
      border: "1px solid #e5e7eb", marginBottom: 10,
      display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
    }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 15 }}>{job.title}</span>
          {job.match_score && (
            <span style={{ background: scoreColor + "20", color: scoreColor, fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 20 }}>
              {Math.round(job.match_score * 100)}% match
            </span>
          )}
        </div>
        <p style={{ margin: 0, color: "#4b5563", fontSize: 13 }}>
          {job.company} · {job.location || "Remote"} · {job.source}
        </p>
        {job.salary_min && (
          <p style={{ margin: "2px 0 0", color: "#6b7280", fontSize: 12 }}>
            ₹{job.salary_min.toLocaleString()} – ₹{job.salary_max?.toLocaleString() || "?"}
          </p>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
        <a href={job.apply_url} target="_blank" rel="noopener noreferrer"
          style={{ fontSize: 12, color: "#6366f1", textDecoration: "none", padding: "6px 12px", border: "1px solid #6366f1", borderRadius: 8 }}>
          View
        </a>
        <button onClick={() => onApply(job.id)}
          disabled={applying === job.id}
          style={{
            fontSize: 12, color: "#fff", background: applying === job.id ? "#a5b4fc" : "#6366f1",
            border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer",
          }}>
          {applying === job.id ? "Applying..." : "Auto-apply"}
        </button>
      </div>
    </div>
  );
}

// ── Application Row ───────────────────────────────────────────
const STATUS_COLORS = {
  applied: { bg: "#dbeafe", text: "#1d4ed8" },
  interview: { bg: "#d1fae5", text: "#065f46" },
  rejected: { bg: "#fee2e2", text: "#991b1b" },
  offer: { bg: "#fef3c7", text: "#92400e" },
  pending: { bg: "#f3f4f6", text: "#374151" },
};

function AppRow({ app, onStatusChange }) {
  const c = STATUS_COLORS[app.status] || STATUS_COLORS.pending;
  return (
    <tr style={{ borderBottom: "1px solid #f3f4f6" }}>
      <td style={{ padding: "10px 8px", fontSize: 14 }}>{app.job?.title || `Job #${app.job_id}`}</td>
      <td style={{ padding: "10px 8px", fontSize: 14, color: "#4b5563" }}>{app.job?.company || "—"}</td>
      <td style={{ padding: "10px 8px" }}>
        <select value={app.status} onChange={(e) => onStatusChange(app.id, e.target.value)}
          style={{ background: c.bg, color: c.text, border: "none", borderRadius: 20, padding: "3px 10px", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          {Object.keys(STATUS_COLORS).map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      </td>
      <td style={{ padding: "10px 8px", fontSize: 12, color: "#9ca3af" }}>
        {app.applied_at ? new Date(app.applied_at).toLocaleDateString() : "—"}
      </td>
      <td style={{ padding: "10px 8px", fontSize: 12, color: "#9ca3af" }}>
        {app.match_score ? `${Math.round(app.match_score * 100)}%` : "—"}
      </td>
    </tr>
  );
}

// ── Main App ──────────────────────────────────────────────────
export default function App() {
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [tab, setTab] = useState("dashboard");
  const [stats, setStats] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [applying, setApplying] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState(null);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [collecting, setCollecting] = useState(false);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    if (token) {
      loadDashboard();
      loadJobs();
      loadApplications();
    }
  }, [token]);

  const login = async () => {
    try {
      const data = await api.post("/auth/login", loginForm);
      localStorage.setItem("token", data.access_token);
      setToken(data.access_token);
      showToast(`Welcome back, ${data.full_name}!`);
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  const logout = () => {
    localStorage.removeItem("token");
    setToken(null);
    setStats(null);
  };

  const loadDashboard = async () => {
    try {
      const data = await api.get("/dashboard/stats");
      setStats(data);
    } catch (e) { console.error(e); }
  };

  const loadJobs = async () => {
    try {
      const data = await api.get("/jobs/matched?limit=20");
      setJobs(data);
    } catch (e) { console.error(e); }
  };

  const loadApplications = async () => {
    try {
      const data = await api.get("/applications/");
      setApplications(data);
    } catch (e) { console.error(e); }
  };

  const collectJobs = async () => {
    setCollecting(true);
    try {
      await api.post("/jobs/collect", {});
      showToast("Job collection started! Check back in a few minutes.");
      setTimeout(loadJobs, 5000);
    } catch (e) {
      showToast(e.message, "error");
    }
    setCollecting(false);
  };

  const applyToJob = async (jobId) => {
    setApplying(jobId);
    try {
      await api.post("/applications/submit", { job_id: jobId, mode: "semi-auto" });
      showToast("Form auto-filled! Check your browser to review and submit.");
      loadApplications();
    } catch (e) {
      showToast(e.message, "error");
    }
    setApplying(null);
  };

  const updateStatus = async (appId, status) => {
    try {
      await api.patch(`/applications/${appId}/status`, { status });
      loadApplications();
      loadDashboard();
    } catch (e) {
      showToast(e.message, "error");
    }
  };

  // ── Login Screen ──────────────────────────────────────────
  if (!token) {
    return (
      <div style={{ minHeight: "100vh", background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ background: "#fff", borderRadius: 16, padding: "2.5rem", width: "100%", maxWidth: 400, boxShadow: "0 4px 24px rgba(0,0,0,0.08)" }}>
          <h1 style={{ margin: "0 0 0.25rem", fontSize: 22, fontWeight: 700, color: "#111827" }}>Job Automation</h1>
          <p style={{ margin: "0 0 1.5rem", color: "#6b7280", fontSize: 14 }}>Sign in to your account</p>
          <input type="email" placeholder="Email" value={loginForm.email}
            onChange={e => setLoginForm(p => ({ ...p, email: e.target.value }))}
            style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #e5e7eb", marginBottom: 10, fontSize: 14, boxSizing: "border-box" }} />
          <input type="password" placeholder="Password" value={loginForm.password}
            onChange={e => setLoginForm(p => ({ ...p, password: e.target.value }))}
            onKeyDown={e => e.key === "Enter" && login()}
            style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #e5e7eb", marginBottom: 16, fontSize: 14, boxSizing: "border-box" }} />
          <button onClick={login} style={{ width: "100%", padding: "10px", background: "#6366f1", color: "#fff", border: "none", borderRadius: 8, fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
            Sign In
          </button>
          <p style={{ margin: "12px 0 0", textAlign: "center", fontSize: 13, color: "#6b7280" }}>
            New user? <a href="/docs" style={{ color: "#6366f1" }}>Use POST /auth/register via API</a>
          </p>
        </div>
      </div>
    );
  }

  // ── Dashboard ─────────────────────────────────────────────
  const tabs = ["dashboard", "jobs", "applications"];

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", fontFamily: "system-ui, sans-serif" }}>
      {/* Toast */}
      {toast && (
        <div style={{
          position: "fixed", top: 16, right: 16, zIndex: 1000,
          background: toast.type === "error" ? "#fef2f2" : "#f0fdf4",
          border: `1px solid ${toast.type === "error" ? "#fca5a5" : "#86efac"}`,
          color: toast.type === "error" ? "#dc2626" : "#16a34a",
          padding: "10px 16px", borderRadius: 10, fontSize: 14, fontWeight: 500,
          maxWidth: 360,
        }}>{toast.msg}</div>
      )}

      {/* Navbar */}
      <nav style={{ background: "#fff", borderBottom: "1px solid #e5e7eb", padding: "0 1.5rem", display: "flex", alignItems: "center", height: 56, gap: 24 }}>
        <span style={{ fontWeight: 700, fontSize: 16, color: "#6366f1" }}>⚡ JobBot</span>
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)} style={{
            background: "none", border: "none", cursor: "pointer", fontSize: 14, fontWeight: 500,
            color: tab === t ? "#6366f1" : "#6b7280",
            borderBottom: tab === t ? "2px solid #6366f1" : "2px solid transparent",
            padding: "16px 4px", margin: 0, textTransform: "capitalize",
          }}>{t}</button>
        ))}
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <button onClick={collectJobs} disabled={collecting} style={{
            fontSize: 13, padding: "6px 14px", borderRadius: 8,
            background: "#ede9fe", color: "#6d28d9", border: "none", cursor: "pointer", fontWeight: 500,
          }}>
            {collecting ? "Collecting..." : "🔄 Collect Jobs"}
          </button>
          <button onClick={logout} style={{ fontSize: 13, padding: "6px 14px", borderRadius: 8, background: "#fee2e2", color: "#dc2626", border: "none", cursor: "pointer" }}>
            Sign out
          </button>
        </div>
      </nav>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "1.5rem" }}>

        {/* Dashboard Tab */}
        {tab === "dashboard" && stats && (
          <>
            <h2 style={{ margin: "0 0 1rem", fontSize: 20, fontWeight: 700 }}>Overview</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12, marginBottom: "1.5rem" }}>
              <StatCard label="Total Applications" value={stats.total_applications} color="#6366f1" />
              <StatCard label="Applied" value={stats.applied} color="#3b82f6" />
              <StatCard label="Interviews" value={stats.interview} color="#10b981" />
              <StatCard label="Offers" value={stats.offer} color="#f59e0b" />
              <StatCard label="Response Rate" value={`${stats.response_rate}%`} color="#8b5cf6" />
              <StatCard label="Jobs Today" value={stats.jobs_collected_today} color="#06b6d4" />
            </div>

            {stats.top_matched_jobs?.length > 0 && (
              <>
                <h3 style={{ margin: "1.5rem 0 0.75rem", fontSize: 16, fontWeight: 600 }}>Top Matched Jobs</h3>
                {stats.top_matched_jobs.map(job => (
                  <JobCard key={job.id} job={job} onApply={applyToJob} applying={applying} />
                ))}
              </>
            )}

            {stats.top_companies?.length > 0 && (
              <>
                <h3 style={{ margin: "1.5rem 0 0.75rem", fontSize: 16, fontWeight: 600 }}>Companies Applied To</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {stats.top_companies.map(c => (
                    <div key={c.company} style={{ background: "#ede9fe", color: "#6d28d9", padding: "4px 12px", borderRadius: 20, fontSize: 13, fontWeight: 500 }}>
                      {c.company} ({c.count})
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {/* Jobs Tab */}
        {tab === "jobs" && (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Matched Jobs</h2>
              <span style={{ fontSize: 13, color: "#6b7280" }}>{jobs.length} jobs found (last 3 days)</span>
            </div>
            {jobs.length === 0 ? (
              <div style={{ textAlign: "center", padding: "3rem", color: "#9ca3af" }}>
                <p>No matched jobs yet.</p>
                <button onClick={collectJobs} style={{ background: "#6366f1", color: "#fff", border: "none", padding: "10px 20px", borderRadius: 8, cursor: "pointer" }}>
                  Collect Jobs Now
                </button>
              </div>
            ) : (
              jobs.map(job => <JobCard key={job.id} job={job} onApply={applyToJob} applying={applying} />)
            )}
          </>
        )}

        {/* Applications Tab */}
        {tab === "applications" && (
          <>
            <h2 style={{ margin: "0 0 1rem", fontSize: 20, fontWeight: 700 }}>Applications Tracker</h2>
            {applications.length === 0 ? (
              <div style={{ textAlign: "center", padding: "3rem", color: "#9ca3af" }}>
                <p>No applications yet. Go to Jobs tab to start applying!</p>
              </div>
            ) : (
              <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #e5e7eb", overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#f9fafb", fontSize: 12, color: "#6b7280", fontWeight: 600, textTransform: "uppercase" }}>
                      <th style={{ padding: "10px 8px", textAlign: "left" }}>Job Title</th>
                      <th style={{ padding: "10px 8px", textAlign: "left" }}>Company</th>
                      <th style={{ padding: "10px 8px", textAlign: "left" }}>Status</th>
                      <th style={{ padding: "10px 8px", textAlign: "left" }}>Applied</th>
                      <th style={{ padding: "10px 8px", textAlign: "left" }}>Match</th>
                    </tr>
                  </thead>
                  <tbody>
                    {applications.map(app => (
                      <AppRow key={app.id} app={app} onStatusChange={updateStatus} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
