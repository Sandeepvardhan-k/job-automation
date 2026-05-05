import { useState, useEffect, useCallback } from "react";

const API = "http://localhost:8000";

const api = {
  async req(path, opts = {}) {
    const token = localStorage.getItem("jat");
    const res = await fetch(`${API}${path}`, {
      ...opts,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {}),
      },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Error ${res.status}`);
    }
    return res.json();
  },
  get: (p) => api.req(p),
  post: (p, b) => api.req(p, { method: "POST", body: JSON.stringify(b) }),
  put: (p, b) => api.req(p, { method: "PUT", body: JSON.stringify(b) }),
  patch: (p, b) => api.req(p, { method: "PATCH", body: JSON.stringify(b) }),
};

const STATUS_META = {
  pending:      { label: "Pending",      color: "#94a3b8", bg: "#1e293b" },
  applied:      { label: "Applied",      color: "#3b82f6", bg: "#1e3a5f" },
  under_review: { label: "Under Review", color: "#8b5cf6", bg: "#2e1a5e" },
  interview:    { label: "Interview",    color: "#10b981", bg: "#0a3728" },
  offer:        { label: "Offer",        color: "#f59e0b", bg: "#3a2200" },
  rejected:     { label: "Rejected",     color: "#ef4444", bg: "#3a1a1a" },
};

function Toast({ msg, type, onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 4000); return () => clearTimeout(t); }, []);
  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      background: "#1e293b",
      border: `1px solid ${type === "error" ? "#ef4444" : "#10b981"}`,
      borderLeft: `4px solid ${type === "error" ? "#ef4444" : "#10b981"}`,
      color: "#e2e8f0", padding: "12px 20px", borderRadius: 12,
      fontSize: 14, fontWeight: 500, maxWidth: 360,
      boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
    }}>{msg}</div>
  );
}

function StatCard({ icon, label, value, color }) {
  return (
    <div style={{
      background: "#16213e", borderRadius: 16, padding: "20px 24px",
      border: "1px solid #1e3a5f", flex: 1, minWidth: 130,
    }}>
      <div style={{ fontSize: 24, marginBottom: 8 }}>{icon}</div>
      <div style={{ fontSize: 28, fontWeight: 800, color }}>{value}</div>
      <div style={{ fontSize: 12, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</div>
    </div>
  );
}

function JobCard({ job, onApply, applying, applied }) {
  const score = job.match_score || 0;
  const scoreColor = score >= 0.8 ? "#10b981" : score >= 0.6 ? "#f59e0b" : "#64748b";
  return (
    <div style={{
      background: "#16213e", borderRadius: 16, padding: "20px 24px",
      border: "1px solid #1e3a5f", marginBottom: 12,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700, fontSize: 16, color: "#e2e8f0" }}>{job.title}</span>
            {score > 0 && (
              <span style={{ background: scoreColor + "25", color: scoreColor, fontSize: 12, fontWeight: 700, padding: "2px 10px", borderRadius: 20, border: `1px solid ${scoreColor}40` }}>
                {Math.round(score * 100)}% match
              </span>
            )}
            {applied && <span style={{ background: "#1e3a5f", color: "#3b82f6", fontSize: 12, fontWeight: 600, padding: "2px 10px", borderRadius: 20 }}>Applied ✓</span>}
          </div>
          <div style={{ color: "#94a3b8", fontSize: 14, marginBottom: 4 }}>
            <strong style={{ color: "#cbd5e1" }}>{job.company}</strong>
            {job.location && <span> · {job.location}</span>}
            {job.job_type && <span> · {job.job_type}</span>}
          </div>
          {job.salary_min && (
            <div style={{ color: "#10b981", fontSize: 13, fontWeight: 600, marginTop: 4 }}>
              ₹{(job.salary_min / 100000).toFixed(1)}L – ₹{((job.salary_max || job.salary_min) / 100000).toFixed(1)}L/yr
            </div>
          )}
          {job.description && (
            <div style={{ color: "#64748b", fontSize: 13, marginTop: 8, lineHeight: 1.5 }}>
              {job.description.slice(0, 130)}...
            </div>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 }}>
          <a href={job.apply_url} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 13, color: "#94a3b8", textDecoration: "none", padding: "8px 16px", border: "1px solid #334155", borderRadius: 10, textAlign: "center", whiteSpace: "nowrap" }}>
            View Job
          </a>
          {!applied && (
            <button onClick={() => onApply(job.id)} disabled={applying === job.id}
              style={{ fontSize: 13, color: "#fff", background: applying === job.id ? "#334155" : "linear-gradient(135deg, #3b82f6, #6366f1)", border: "none", borderRadius: 10, padding: "8px 16px", cursor: applying === job.id ? "not-allowed" : "pointer", whiteSpace: "nowrap", fontWeight: 600 }}>
              {applying === job.id ? "Applying..." : "Auto Apply"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function ApplicationRow({ app, onStatusChange }) {
  const meta = STATUS_META[app.status] || STATUS_META.pending;
  return (
    <tr style={{ borderBottom: "1px solid #1e3a5f" }}>
      <td style={{ padding: "14px 16px", color: "#e2e8f0", fontSize: 14, fontWeight: 600 }}>{app.job?.title || `Job #${app.job_id}`}</td>
      <td style={{ padding: "14px 16px", color: "#94a3b8", fontSize: 14 }}>{app.job?.company || "—"}</td>
      <td style={{ padding: "14px 16px" }}>
        <select value={app.status} onChange={e => onStatusChange(app.id, e.target.value)}
          style={{ background: meta.bg, color: meta.color, border: `1px solid ${meta.color}50`, borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          {Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </td>
      <td style={{ padding: "14px 16px", color: "#64748b", fontSize: 13 }}>
        {app.applied_at ? new Date(app.applied_at).toLocaleDateString("en-IN") : "—"}
      </td>
      <td style={{ padding: "14px 16px", color: "#3b82f6", fontSize: 13, fontWeight: 600 }}>
        {app.match_score ? `${Math.round(app.match_score * 100)}%` : "—"}
      </td>
    </tr>
  );
}

function ProfileForm({ onSave }) {
  const [form, setForm] = useState({
    phone: "", location: "", linkedin_url: "", github_url: "",
    headline: "", summary: "", years_experience: "",
    skills: "", education_degree: "", education_institution: "",
    current_title: "", current_company: "",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/profile/").then(data => {
      setForm({
        phone: data.phone || "",
        location: data.location || "",
        linkedin_url: data.linkedin_url || "",
        github_url: data.github_url || "",
        headline: data.headline || "",
        summary: data.summary || "",
        years_experience: data.years_experience || "",
        skills: (data.skills || []).join(", "),
        education_degree: data.education?.[0]?.degree || "",
        education_institution: data.education?.[0]?.institution || "",
        current_title: data.experience?.[0]?.title || "",
        current_company: data.experience?.[0]?.company || "",
      });
    }).catch(() => {});
  }, []);

  const inputStyle = {
    width: "100%", padding: "10px 14px", borderRadius: 10,
    background: "#0f172a", border: "1px solid #334155",
    color: "#e2e8f0", fontSize: 14, boxSizing: "border-box", outline: "none",
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/profile/", {
        phone: form.phone, location: form.location,
        linkedin_url: form.linkedin_url, github_url: form.github_url,
        headline: form.headline, summary: form.summary,
        years_experience: parseFloat(form.years_experience) || 0,
        skills: form.skills.split(",").map(s => s.trim()).filter(Boolean),
        education: form.education_degree ? [{ degree: form.education_degree, institution: form.education_institution, year: 2023 }] : [],
        experience: form.current_title ? [{ title: form.current_title, company: form.current_company, start_date: "2022-01", end_date: "Present" }] : [],
      });
      onSave("Profile saved!");
    } catch (e) { onSave(e.message, true); }
    setSaving(false);
  };

  return (
    <div style={{ maxWidth: 700 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>My Profile</h2>
      <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>The more complete your profile, the better jobs we find for you</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px 24px", marginBottom: 16 }}>
        {[
          ["Phone Number", "phone", "+91-9876543210"],
          ["City / Location", "location", "Hyderabad, India"],
          ["Current Job Title", "current_title", "Software Developer"],
          ["Current Company", "current_company", "Company Name"],
          ["Years of Experience", "years_experience", "2"],
          ["Education Degree", "education_degree", "B.Tech Computer Science"],
          ["University / College", "education_institution", "Your University"],
          ["LinkedIn URL", "linkedin_url", "https://linkedin.com/in/yourname"],
        ].map(([label, field, placeholder]) => (
          <div key={field}>
            <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</label>
            <input value={form[field]} placeholder={placeholder} onChange={e => setForm(p => ({ ...p, [field]: e.target.value }))} style={inputStyle} />
          </div>
        ))}
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>Professional Headline</label>
        <input value={form.headline} placeholder="Python Developer | FastAPI | AWS | 3 years experience" onChange={e => setForm(p => ({ ...p, headline: e.target.value }))} style={inputStyle} />
      </div>
      <div style={{ marginBottom: 16 }}>
        <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>About Me</label>
        <textarea value={form.summary} rows={3} placeholder="Brief description of your background..." onChange={e => setForm(p => ({ ...p, summary: e.target.value }))} style={{ ...inputStyle, resize: "vertical" }} />
      </div>
      <div style={{ marginBottom: 24 }}>
        <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>My Skills (separate with commas)</label>
        <input value={form.skills} placeholder="Python, JavaScript, React, SQL, FastAPI, Docker" onChange={e => setForm(p => ({ ...p, skills: e.target.value }))} style={inputStyle} />
        <div style={{ color: "#475569", fontSize: 12, marginTop: 4 }}>The more accurate your skills, the better your job matches</div>
      </div>
      <button onClick={save} disabled={saving}
        style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 32px", fontSize: 15, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}>
        {saving ? "Saving..." : "Save My Profile"}
      </button>
    </div>
  );
}

function PreferencesForm({ onSave }) {
  const [form, setForm] = useState({
    roles: "", locations: "", min_salary: "",
    auto_apply: false, max_daily: "10", min_score: "50",
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/profile/preferences").then(data => {
      setForm({
        roles: (data.desired_roles || []).join(", "),
        locations: (data.desired_locations || []).join(", "),
        min_salary: data.min_salary || "",
        auto_apply: data.auto_apply_enabled || false,
        max_daily: String(data.max_daily_applications || 10),
        min_score: String(Math.round((data.min_match_score || 0.5) * 100)),
      });
    }).catch(() => {});
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/profile/preferences", {
        desired_roles: form.roles.split(",").map(s => s.trim()).filter(Boolean),
        desired_locations: form.locations.split(",").map(s => s.trim()).filter(Boolean),
        min_salary: form.min_salary ? parseInt(form.min_salary) : null,
        job_types: ["full-time"],
        min_match_score: parseInt(form.min_score) / 100,
        auto_apply_enabled: form.auto_apply,
        max_daily_applications: parseInt(form.max_daily) || 10,
        sources: ["adzuna", "indeed"],
      });
      onSave("Preferences saved!");
    } catch (e) { onSave(e.message, true); }
    setSaving(false);
  };

  const inputStyle = {
    width: "100%", padding: "10px 14px", borderRadius: 10,
    background: "#0f172a", border: "1px solid #334155",
    color: "#e2e8f0", fontSize: 14, boxSizing: "border-box", outline: "none",
  };

  return (
    <div style={{ maxWidth: 700 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>Job Preferences</h2>
      <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>Tell us what kind of job you are looking for</p>
      {[
        { label: "Job Titles I Want", field: "roles", placeholder: "Software Engineer, Python Developer, Backend Developer", hint: "Separate each title with a comma" },
        { label: "Preferred Cities / Locations", field: "locations", placeholder: "Hyderabad, Bangalore, Remote", hint: "Add Remote if open to work from home" },
        { label: "Minimum Salary Per Year (₹)", field: "min_salary", placeholder: "500000", hint: "Leave blank to see all salaries" },
      ].map(({ label, field, placeholder, hint }) => (
        <div key={field} style={{ marginBottom: 20 }}>
          <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</label>
          <input value={form[field]} placeholder={placeholder} onChange={e => setForm(p => ({ ...p, [field]: e.target.value }))} style={inputStyle} />
          {hint && <div style={{ color: "#475569", fontSize: 12, marginTop: 4 }}>{hint}</div>}
        </div>
      ))}
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
          Minimum Match Quality: {form.min_score}%
        </label>
        <input type="range" min="20" max="90" value={form.min_score} onChange={e => setForm(p => ({ ...p, min_score: e.target.value }))} style={{ width: "100%", accentColor: "#3b82f6" }} />
        <div style={{ display: "flex", justifyContent: "space-between", color: "#475569", fontSize: 12, marginTop: 4 }}>
          <span>Show more jobs</span><span>Only best matches</span>
        </div>
      </div>
      <div style={{ marginBottom: 20 }}>
        <label style={{ display: "block", color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>Max Applications Per Day</label>
        <input type="number" min="1" max="50" value={form.max_daily} onChange={e => setForm(p => ({ ...p, max_daily: e.target.value }))} style={{ ...inputStyle, width: 120 }} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 28, padding: "16px 20px", background: "#0f172a", borderRadius: 14, border: "1px solid #334155" }}>
        <div onClick={() => setForm(p => ({ ...p, auto_apply: !p.auto_apply }))}
          style={{ width: 48, height: 26, borderRadius: 13, cursor: "pointer", background: form.auto_apply ? "#3b82f6" : "#334155", position: "relative", transition: "background 0.2s", flexShrink: 0 }}>
          <div style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: form.auto_apply ? 25 : 3, transition: "left 0.2s" }} />
        </div>
        <div>
          <div style={{ color: "#e2e8f0", fontSize: 15, fontWeight: 700 }}>Auto-Apply Mode</div>
          <div style={{ color: "#64748b", fontSize: 13, marginTop: 2 }}>Automatically apply to matching jobs every 8 hours</div>
        </div>
      </div>
      <button onClick={save} disabled={saving}
        style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 32px", fontSize: 15, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}>
        {saving ? "Saving..." : "Save Preferences"}
      </button>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem("jat"));
  const [tab, setTab] = useState("dashboard");
  const [stats, setStats] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [applications, setApplications] = useState([]);
  const [applying, setApplying] = useState(null);
  const [collecting, setCollecting] = useState(false);
  const [toast, setToast] = useState(null);
  const [loginForm, setLoginForm] = useState({ email: "", password: "", name: "", mode: "login" });
  const [appliedIds, setAppliedIds] = useState(new Set());

  const showToast = (msg, isError = false) => setToast({ msg, type: isError ? "error" : "success" });

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [s, j, a] = await Promise.all([
        api.get("/dashboard/stats").catch(() => null),
        api.get("/jobs/matched?limit=30&min_score=0.3").catch(() => []),
        api.get("/applications/").catch(() => []),
      ]);
      if (s) setStats(s);
      setJobs(j || []);
      const apps = a || [];
      setApplications(apps);
      setAppliedIds(new Set(apps.map(ap => ap.job_id)));
    } catch (e) { console.error(e); }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const login = async () => {
    try {
      if (loginForm.mode === "register") {
        await api.post("/auth/register", { email: loginForm.email, password: loginForm.password, full_name: loginForm.name });
      }
      const data = await api.post("/auth/login", { email: loginForm.email, password: loginForm.password });
      localStorage.setItem("jat", data.access_token);
      setToken(data.access_token);
      showToast(`Welcome, ${data.full_name}!`);
    } catch (e) { showToast(e.message, true); }
  };

  const collectJobs = async () => {
    setCollecting(true);
    showToast("Searching for fresh jobs... this takes about 1 minute");
    try {
      await api.post("/jobs/collect", {});
      setTimeout(() => { load(); setCollecting(false); }, 60000);
    } catch (e) { showToast(e.message, true); setCollecting(false); }
  };

  const applyToJob = async (jobId) => {
    setApplying(jobId);
    try {
      await api.post("/applications/submit", { job_id: jobId, mode: "semi-auto" });
      showToast("Form auto-filled! Review in browser and click Submit.");
      load();
    } catch (e) { showToast(e.message, true); }
    setApplying(null);
  };

  const updateStatus = async (appId, status) => {
    try { await api.patch(`/applications/${appId}/status`, { status }); load(); }
    catch (e) { showToast(e.message, true); }
  };

  const logout = () => { localStorage.removeItem("jat"); setToken(null); };

  if (!token) {
    const isReg = loginForm.mode === "register";
    const inputStyle = { width: "100%", padding: "12px 16px", borderRadius: 12, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 15, marginBottom: 12, outline: "none", boxSizing: "border-box" };
    return (
      <div style={{ minHeight: "100vh", background: "#0a0f1e", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ background: "#16213e", borderRadius: 24, padding: "48px 40px", width: "100%", maxWidth: 420, border: "1px solid #1e3a5f", boxShadow: "0 32px 64px rgba(0,0,0,0.5)" }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚡</div>
            <h1 style={{ fontSize: 26, fontWeight: 800, color: "#e2e8f0", margin: 0 }}>JobBot AI</h1>
            <p style={{ color: "#64748b", fontSize: 14, margin: "8px 0 0" }}>{isReg ? "Create your free account" : "Sign in to your job search assistant"}</p>
          </div>
          {isReg && <input placeholder="Your full name" value={loginForm.name} onChange={e => setLoginForm(p => ({ ...p, name: e.target.value }))} style={inputStyle} />}
          <input type="email" placeholder="Email address" value={loginForm.email} onChange={e => setLoginForm(p => ({ ...p, email: e.target.value }))} style={inputStyle} />
          <input type="password" placeholder="Password" value={loginForm.password} onChange={e => setLoginForm(p => ({ ...p, password: e.target.value }))} onKeyDown={e => e.key === "Enter" && login()} style={{ ...inputStyle, marginBottom: 20 }} />
          <button onClick={login} style={{ width: "100%", padding: "14px", fontSize: 16, fontWeight: 700, background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, cursor: "pointer", marginBottom: 16 }}>
            {isReg ? "Create Account" : "Sign In"}
          </button>
          <p style={{ textAlign: "center", color: "#64748b", fontSize: 14, margin: 0 }}>
            {isReg ? "Already have an account? " : "New here? "}
            <span onClick={() => setLoginForm(p => ({ ...p, mode: isReg ? "login" : "register" }))} style={{ color: "#3b82f6", cursor: "pointer", fontWeight: 600 }}>
              {isReg ? "Sign In" : "Create Account"}
            </span>
          </p>
        </div>
        {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      </div>
    );
  }

  const tabs = [
    { id: "dashboard", icon: "📊", label: "Overview" },
    { id: "jobs",      icon: "🔍", label: "Find Jobs" },
    { id: "applied",   icon: "📋", label: "My Applications" },
    { id: "profile",   icon: "👤", label: "My Profile" },
    { id: "prefs",     icon: "⚙️", label: "Job Preferences" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#0a0f1e", fontFamily: "system-ui, sans-serif", color: "#e2e8f0" }}>
      <nav style={{ background: "#16213e", borderBottom: "1px solid #1e3a5f", padding: "0 24px", display: "flex", alignItems: "center", height: 64, gap: 4, position: "sticky", top: 0, zIndex: 100 }}>
        <span style={{ fontWeight: 800, fontSize: 18, color: "#3b82f6", marginRight: 16 }}>⚡ JobBot</span>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            style={{ background: tab === t.id ? "#0f172a" : "none", border: "none", cursor: "pointer", color: tab === t.id ? "#3b82f6" : "#64748b", padding: "8px 14px", borderRadius: 10, fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
        <div style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
          <button onClick={collectJobs} disabled={collecting}
            style={{ fontSize: 13, padding: "8px 16px", borderRadius: 10, background: collecting ? "#1e3a5f" : "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", cursor: collecting ? "not-allowed" : "pointer", fontWeight: 600 }}>
            {collecting ? "⏳ Searching..." : "🔄 Find New Jobs"}
          </button>
          <button onClick={logout} style={{ fontSize: 13, padding: "8px 14px", borderRadius: 10, background: "#1e3a5f", color: "#94a3b8", border: "none", cursor: "pointer" }}>Sign Out</button>
        </div>
      </nav>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 24px" }}>

        {tab === "dashboard" && (
          <>
            <h2 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 20px" }}>Welcome back! 👋</h2>
            {stats ? (
              <>
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 28 }}>
                  <StatCard icon="📤" label="Total Applied" value={stats.applied} color="#3b82f6" />
                  <StatCard icon="🎤" label="Interviews" value={stats.interview} color="#10b981" />
                  <StatCard icon="🎁" label="Offers" value={stats.offer} color="#f59e0b" />
                  <StatCard icon="📈" label="Response Rate" value={`${stats.response_rate}%`} color="#8b5cf6" />
                  <StatCard icon="🔍" label="Jobs Found Today" value={stats.jobs_collected_today} color="#06b6d4" />
                </div>
                {stats.top_matched_jobs?.length > 0 && (
                  <>
                    <p style={{ color: "#64748b", fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 14 }}>Top Matches For You</p>
                    {stats.top_matched_jobs.slice(0, 3).map(job => <JobCard key={job.id} job={job} onApply={applyToJob} applying={applying} applied={appliedIds.has(job.id)} />)}
                  </>
                )}
                {stats.total_applications === 0 && (
                  <div style={{ textAlign: "center", padding: "60px 20px", background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f" }}>
                    <div style={{ fontSize: 48, marginBottom: 16 }}>🚀</div>
                    <h3 style={{ color: "#e2e8f0", margin: "0 0 8px" }}>Ready to start?</h3>
                    <p style={{ color: "#64748b", marginBottom: 24 }}>Complete your profile and preferences, then search for jobs</p>
                    <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                      <button onClick={() => setTab("profile")} style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 24px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Set Up My Profile →</button>
                      <button onClick={() => setTab("prefs")} style={{ background: "#1e3a5f", color: "#94a3b8", border: "none", borderRadius: 12, padding: "12px 24px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>Set Job Preferences →</button>
                    </div>
                  </div>
                )}
              </>
            ) : <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>Loading...</div>}
          </>
        )}

        {tab === "jobs" && (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>Jobs Matched For You</h2>
                <p style={{ color: "#64748b", margin: "4px 0 0", fontSize: 14 }}>{jobs.length} jobs · ranked by AI match score</p>
              </div>
              <button onClick={collectJobs} disabled={collecting}
                style={{ background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", borderRadius: 12, padding: "10px 20px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                {collecting ? "⏳ Searching..." : "🔄 Search Fresh Jobs"}
              </button>
            </div>
            {jobs.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>🔍</div>
                <h3 style={{ color: "#e2e8f0", margin: "0 0 8px" }}>No jobs found yet</h3>
                <p style={{ color: "#64748b", marginBottom: 20 }}>Fill in your profile and preferences first, then search</p>
                <button onClick={collectJobs} style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 28px", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>Search For Jobs Now</button>
              </div>
            ) : jobs.map(job => <JobCard key={job.id} job={job} onApply={applyToJob} applying={applying} applied={appliedIds.has(job.id)} />)}
          </>
        )}

        {tab === "applied" && (
          <>
            <h2 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 8px" }}>My Applications</h2>
            <p style={{ color: "#64748b", margin: "0 0 24px", fontSize: 14 }}>Track the status of every job you have applied to</p>
            {applications.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
                <h3 style={{ color: "#e2e8f0", margin: "0 0 8px" }}>No applications yet</h3>
                <p style={{ color: "#64748b" }}>Go to Find Jobs and click Auto Apply on any job to get started!</p>
              </div>
            ) : (
              <div style={{ background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f", overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: "#0f172a" }}>
                      {["Job Title", "Company", "Status", "Date Applied", "Match %"].map(h => (
                        <th key={h} style={{ padding: "14px 16px", textAlign: "left", color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {applications.map(app => <ApplicationRow key={app.id} app={app} onStatusChange={updateStatus} />)}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === "profile" && <ProfileForm onSave={(msg, isErr) => { showToast(msg, isErr); if (!isErr) load(); }} />}
        {tab === "prefs" && <PreferencesForm onSave={(msg, isErr) => { showToast(msg, isErr); if (!isErr) load(); }} />}

      </div>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}
