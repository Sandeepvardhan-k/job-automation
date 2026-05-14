import { useState, useEffect, useCallback, useRef } from "react";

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
  async upload(path, file) {
    const token = localStorage.getItem("jat");
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || `Error ${res.status}`);
    }
    return res.json();
  },
};

const STATUS_META = {
  pending:      { label: "Pending",      color: "#94a3b8", bg: "#1e293b" },
  applied:      { label: "Applied",      color: "#3b82f6", bg: "#1e3a5f" },
  under_review: { label: "Under Review", color: "#8b5cf6", bg: "#2e1a5e" },
  interview:    { label: "Interview 🎤", color: "#10b981", bg: "#0a3728" },
  offer:        { label: "Offer 🎉",     color: "#f59e0b", bg: "#3a2200" },
  rejected:     { label: "Rejected",     color: "#ef4444", bg: "#3a1a1a" },
};

function Toast({ msg, type, onClose }) {
  useEffect(() => { const t = setTimeout(onClose, 5000); return () => clearTimeout(t); }, []);
  return (
    <div style={{
      position: "fixed", bottom: 24, right: 24, zIndex: 9999,
      background: "#1e293b", border: `1px solid ${type === "error" ? "#ef4444" : "#10b981"}`,
      borderLeft: `4px solid ${type === "error" ? "#ef4444" : "#10b981"}`,
      color: "#e2e8f0", padding: "14px 20px", borderRadius: 12,
      fontSize: 14, fontWeight: 500, maxWidth: 380, boxShadow: "0 8px 32px rgba(0,0,0,0.5)",
    }}>{msg}</div>
  );
}

// ── Resume Upload Component ───────────────────────────────────
function ResumeUploader({ onTextExtracted, currentText }) {
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    api.get("/features/resume-text").then(data => {
      if (data.found && data.text && !currentText) {
        onTextExtracted(data.text, data.filename);
        setUploaded(true);
      }
    }).catch(() => {});
  }, []);

  const handleUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    try {
      const data = await api.upload("/features/upload-resume-pdf", file);
      if (data.extracted_text) {
        onTextExtracted(data.extracted_text, file.name);
        setUploaded(true);
      }
    } catch (err) { alert("Upload failed: " + err.message); }
    setUploading(false);
  };

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <label style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>Resume</label>
        {uploaded && <span style={{ color: "#10b981", fontSize: 11, fontWeight: 600 }}>✓ Loaded from your uploaded resume</span>}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt" onChange={handleUpload} style={{ display: "none" }} />
        <button onClick={() => fileRef.current.click()} disabled={uploading}
          style={{ padding: "8px 16px", borderRadius: 10, background: "#1e3a5f", color: "#3b82f6", border: "1px solid #3b82f640", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
          {uploading ? "⏳ Uploading..." : "📄 Upload PDF/Word"}
        </button>
        <span style={{ color: "#475569", fontSize: 12 }}>or paste text below</span>
      </div>
    </div>
  );
}

// ── RESUME TAILOR MODAL ───────────────────────────────────────
function ResumeTailorModal({ job, onClose, onApplyAfterTailor }) {
  const [step, setStep] = useState("tailor"); // tailor | result
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [applying, setApplying] = useState(false);

  // Auto-start tailoring when modal opens
  useEffect(() => {
    tailorResume();
  }, []);

  const tailorResume = async () => {
    setLoading(true);
    setStep("tailor");
    try {
      const data = await api.post("/resume/tailor", { job_id: job.id });
      setResult(data);
      setStep("result");
    } catch (e) {
      alert("Resume tailoring failed: " + e.message + "\n\nMake sure you have uploaded your resume in My Profile.");
      onClose();
    }
    setLoading(false);
  };

  const copyResume = () => {
    navigator.clipboard.writeText(result.tailored_resume);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadResume = () => {
    const blob = new Blob([result.tailored_resume], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Resume_${result.company}_${result.job_title}.txt`.replace(/[^a-zA-Z0-9._-]/g, "_");
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleApply = async () => {
    setApplying(true);
    await onApplyAfterTailor(job.id);
    setApplying(false);
    onClose();
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.88)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#16213e", borderRadius: 20, padding: 28, width: "100%", maxWidth: 800, maxHeight: "92vh", overflowY: "auto", border: "1px solid #1e3a5f" }}>

        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>✨ AI Resume Tailor</h2>
            <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>
              Optimizing your resume for <strong style={{ color: "#e2e8f0" }}>{job.title}</strong> at <strong style={{ color: "#3b82f6" }}>{job.company}</strong>
            </p>
          </div>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#64748b", fontSize: 24, cursor: "pointer" }}>✕</button>
        </div>

        {/* Loading State */}
        {loading && (
          <div style={{ textAlign: "center", padding: "60px 20px" }}>
            <div style={{ fontSize: 48, marginBottom: 16, animation: "spin 2s linear infinite" }}>⚙️</div>
            <h3 style={{ color: "#e2e8f0", margin: "0 0 8px" }}>Tailoring your resume...</h3>
            <p style={{ color: "#64748b", fontSize: 14 }}>AI is analyzing the job requirements and rewriting your resume</p>
            <p style={{ color: "#475569", fontSize: 13, marginTop: 8 }}>This takes 20-30 seconds</p>
            <div style={{ marginTop: 24, display: "flex", justifyContent: "center", gap: 8 }}>
              {["Analyzing job requirements", "Matching your skills", "Rewriting resume", "Adding keywords"].map((step, i) => (
                <div key={i} style={{ background: "#0f172a", borderRadius: 8, padding: "6px 12px", fontSize: 11, color: "#64748b" }}>{step}</div>
              ))}
            </div>
          </div>
        )}

        {/* Result State */}
        {result && step === "result" && (
          <>
            {/* Summary cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginBottom: 20 }}>
              <div style={{ background: "#0a3728", borderRadius: 12, padding: "14px 16px", border: "1px solid #10b98130" }}>
                <div style={{ color: "#10b981", fontSize: 22, fontWeight: 800 }}>{result.keywords_added?.length || 0}</div>
                <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Keywords Added</div>
              </div>
              <div style={{ background: "#1e3a5f", borderRadius: 12, padding: "14px 16px", border: "1px solid #3b82f630" }}>
                <div style={{ color: "#3b82f6", fontSize: 22, fontWeight: 800 }}>{result.changes_made?.length || 0}</div>
                <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>Sections Improved</div>
              </div>
              <div style={{ background: "#2e1a5e", borderRadius: 12, padding: "14px 16px", border: "1px solid #8b5cf630" }}>
                <div style={{ color: "#8b5cf6", fontSize: 13, fontWeight: 700 }}>{result.match_improvement || "Improved"}</div>
                <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>ATS Score</div>
              </div>
            </div>

            {/* Changes made */}
            {result.changes_made?.length > 0 && (
              <div style={{ background: "#0f172a", borderRadius: 12, padding: 16, marginBottom: 16, border: "1px solid #334155" }}>
                <div style={{ color: "#f59e0b", fontWeight: 700, fontSize: 13, marginBottom: 10 }}>✅ Changes Made to Your Resume</div>
                {result.changes_made.map((change, i) => (
                  <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6, color: "#94a3b8", fontSize: 13 }}>
                    <span style={{ color: "#10b981", flexShrink: 0 }}>•</span> {change}
                  </div>
                ))}
              </div>
            )}

            {/* Keywords added */}
            {result.keywords_added?.length > 0 && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.06em" }}>Keywords Added from Job Description</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {result.keywords_added.map(k => (
                    <span key={k} style={{ background: "#10b98120", color: "#10b981", padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600, border: "1px solid #10b98140" }}>{k}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Tailored Resume Preview */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ color: "#94a3b8", fontSize: 12, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>Your Tailored Resume</div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={copyResume}
                    style={{ padding: "6px 14px", background: copied ? "#10b981" : "#1e3a5f", color: "#fff", border: "none", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    {copied ? "✅ Copied!" : "📋 Copy"}
                  </button>
                  <button onClick={downloadResume}
                    style={{ padding: "6px 14px", background: "#2e1a5e", color: "#8b5cf6", border: "1px solid #8b5cf640", borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
                    ⬇️ Download .txt
                  </button>
                </div>
              </div>
              <div style={{
                background: "#0f172a", borderRadius: 12, padding: 20,
                color: "#e2e8f0", fontSize: 13, lineHeight: 1.8,
                whiteSpace: "pre-wrap", maxHeight: 400, overflowY: "auto",
                border: "1px solid #334155", fontFamily: "monospace"
              }}>
                {result.tailored_resume}
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <button onClick={tailorResume} disabled={loading}
                style={{ padding: "14px", background: "#1e3a5f", color: "#94a3b8", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
                🔄 Regenerate
              </button>
              <button onClick={handleApply} disabled={applying}
                style={{ padding: "14px", background: applying ? "#334155" : "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: applying ? "not-allowed" : "pointer" }}>
                {applying ? "⏳ Applying..." : "✅ Apply With This Resume"}
              </button>
            </div>

            <p style={{ color: "#475569", fontSize: 12, textAlign: "center", marginTop: 12 }}>
              💡 Copy or download the tailored resume, then use it when applying
            </p>
          </>
        )}
      </div>
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ── ATS Scanner Modal ─────────────────────────────────────────
function ATSScanner({ job, onClose }) {
  const [resumeText, setResumeText] = useState(localStorage.getItem("resume_text") || "");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleTextExtracted = (text) => { setResumeText(text); localStorage.setItem("resume_text", text); };

  const scan = async () => {
    if (!resumeText.trim()) { alert("Please upload or paste your resume first"); return; }
    setLoading(true);
    localStorage.setItem("resume_text", resumeText);
    try {
      const data = await api.post("/premium/ats-scan", { resume_text: resumeText, job_description: job.description || "", job_title: job.title });
      setResult(data);
    } catch (e) { alert("ATS scan failed: " + e.message); }
    setLoading(false);
  };

  const scoreColor = result ? (result.overall_score >= 80 ? "#10b981" : result.overall_score >= 60 ? "#f59e0b" : "#ef4444") : "#3b82f6";

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#16213e", borderRadius: 20, padding: 28, width: "100%", maxWidth: 700, maxHeight: "90vh", overflowY: "auto", border: "1px solid #1e3a5f" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>🎯 ATS Resume Scanner</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#64748b", fontSize: 24, cursor: "pointer" }}>✕</button>
        </div>
        <p style={{ color: "#64748b", fontSize: 13, marginBottom: 16 }}>Scanning for: <strong style={{ color: "#e2e8f0" }}>{job.title}</strong> at <strong style={{ color: "#3b82f6" }}>{job.company}</strong></p>
        {!result ? (
          <>
            <ResumeUploader onTextExtracted={handleTextExtracted} currentText={resumeText} />
            <textarea value={resumeText} onChange={e => { setResumeText(e.target.value); localStorage.setItem("resume_text", e.target.value); }} rows={8}
              placeholder="Upload your resume above, or paste text here..."
              style={{ width: "100%", padding: "12px", borderRadius: 10, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 13, resize: "vertical", boxSizing: "border-box", outline: "none" }} />
            <button onClick={scan} disabled={loading}
              style={{ width: "100%", marginTop: 16, padding: "14px", background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, fontSize: 15, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1 }}>
              {loading ? "⏳ Scanning... (15-20 seconds)" : "🎯 Scan My Resume"}
            </button>
          </>
        ) : (
          <>
            <div style={{ textAlign: "center", marginBottom: 24 }}>
              <div style={{ width: 120, height: 120, borderRadius: "50%", border: `8px solid ${scoreColor}`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px", flexDirection: "column" }}>
                <div style={{ fontSize: 36, fontWeight: 800, color: scoreColor }}>{result.overall_score}</div>
                <div style={{ fontSize: 12, color: "#64748b" }}>/ 100</div>
              </div>
              <div style={{ fontSize: 22, fontWeight: 700, color: scoreColor }}>{result.grade} — {result.overall_score >= 80 ? "Excellent!" : result.overall_score >= 60 ? "Good Match" : "Needs Work"}</div>
              <p style={{ color: "#94a3b8", fontSize: 14, marginTop: 8 }}>{result.summary}</p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 20 }}>
              {[{ label: "Keywords", score: result.keyword_score }, { label: "Format", score: result.format_score }, { label: "Experience", score: result.experience_score }].map(s => (
                <div key={s.label} style={{ background: "#0f172a", borderRadius: 12, padding: "14px", textAlign: "center" }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: s.score >= 80 ? "#10b981" : s.score >= 60 ? "#f59e0b" : "#ef4444" }}>{s.score}%</div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>{s.label}</div>
                </div>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
              <div style={{ background: "#0a3728", borderRadius: 12, padding: 16 }}>
                <div style={{ color: "#10b981", fontWeight: 700, marginBottom: 10, fontSize: 13 }}>✅ Matched</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{(result.matched_keywords || []).map(k => <span key={k} style={{ background: "#10b98120", color: "#10b981", padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>{k}</span>)}</div>
              </div>
              <div style={{ background: "#3a1a1a", borderRadius: 12, padding: 16 }}>
                <div style={{ color: "#ef4444", fontWeight: 700, marginBottom: 10, fontSize: 13 }}>❌ Missing</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{(result.missing_keywords || []).map(k => <span key={k} style={{ background: "#ef444420", color: "#ef4444", padding: "3px 10px", borderRadius: 20, fontSize: 12, fontWeight: 600 }}>{k}</span>)}</div>
              </div>
            </div>
            <div style={{ background: "#0f172a", borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <div style={{ color: "#f59e0b", fontWeight: 700, marginBottom: 10, fontSize: 13 }}>💡 Improvements</div>
              {(result.improvements || []).map((imp, i) => <div key={i} style={{ display: "flex", gap: 8, marginBottom: 8, color: "#94a3b8", fontSize: 13 }}><span style={{ color: "#f59e0b", flexShrink: 0 }}>{i + 1}.</span> {imp}</div>)}
            </div>
            <button onClick={() => setResult(null)} style={{ width: "100%", padding: "12px", background: "#1e3a5f", color: "#94a3b8", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>← Scan Again</button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Cover Letter Modal ────────────────────────────────────────
function CoverLetterModal({ job, onClose }) {
  const [resumeText, setResumeText] = useState(localStorage.getItem("resume_text") || "");
  const [tone, setTone] = useState("professional");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const handleTextExtracted = (text) => { setResumeText(text); localStorage.setItem("resume_text", text); };
  const generate = async () => {
    if (!resumeText.trim()) { alert("Please upload or paste your resume first"); return; }
    setLoading(true);
    localStorage.setItem("resume_text", resumeText);
    try { const data = await api.post("/premium/cover-letter", { job_id: job.id, resume_text: resumeText, tone }); setResult(data); }
    catch (e) { alert("Generation failed: " + e.message); }
    setLoading(false);
  };
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#16213e", borderRadius: 20, padding: 28, width: "100%", maxWidth: 700, maxHeight: "90vh", overflowY: "auto", border: "1px solid #1e3a5f" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>✍️ Cover Letter</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#64748b", fontSize: 24, cursor: "pointer" }}>✕</button>
        </div>
        <p style={{ color: "#64748b", fontSize: 13, marginBottom: 20 }}>For: <strong style={{ color: "#e2e8f0" }}>{job.title}</strong> at <strong style={{ color: "#3b82f6" }}>{job.company}</strong></p>
        {!result ? (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
              {["professional", "enthusiastic", "concise"].map(t => (
                <button key={t} onClick={() => setTone(t)} style={{ padding: "8px 16px", borderRadius: 10, border: `1px solid ${tone === t ? "#3b82f6" : "#334155"}`, background: tone === t ? "#1e3a5f" : "transparent", color: tone === t ? "#3b82f6" : "#64748b", cursor: "pointer", fontSize: 13, fontWeight: 600, textTransform: "capitalize" }}>{t}</button>
              ))}
            </div>
            <ResumeUploader onTextExtracted={handleTextExtracted} currentText={resumeText} />
            <textarea value={resumeText} onChange={e => { setResumeText(e.target.value); localStorage.setItem("resume_text", e.target.value); }} rows={7}
              placeholder="Upload your resume above, or paste text here..."
              style={{ width: "100%", padding: "12px", borderRadius: 10, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 13, resize: "vertical", boxSizing: "border-box", outline: "none" }} />
            <button onClick={generate} disabled={loading} style={{ width: "100%", marginTop: 16, padding: "14px", background: "linear-gradient(135deg, #8b5cf6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, fontSize: 15, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1 }}>
              {loading ? "⏳ Generating..." : "✍️ Generate Cover Letter"}
            </button>
          </>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <span style={{ color: "#10b981", fontSize: 13, fontWeight: 600 }}>✅ {result.word_count} words</span>
              <button onClick={() => { navigator.clipboard.writeText(result.cover_letter); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
                style={{ marginLeft: "auto", padding: "8px 16px", background: copied ? "#10b981" : "#1e3a5f", color: "#fff", border: "none", borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                {copied ? "✅ Copied!" : "📋 Copy"}
              </button>
            </div>
            <div style={{ background: "#0f172a", borderRadius: 12, padding: 20, color: "#e2e8f0", fontSize: 14, lineHeight: 1.8, whiteSpace: "pre-wrap", marginBottom: 16, border: "1px solid #334155" }}>{result.cover_letter}</div>
            <button onClick={() => setResult(null)} style={{ width: "100%", padding: "12px", background: "#1e3a5f", color: "#94a3b8", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>← Generate Again</button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Interview Prep Modal ──────────────────────────────────────
function InterviewPrepModal({ job, onClose }) {
  const [resumeText, setResumeText] = useState(localStorage.getItem("resume_text") || "");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("technical");
  const [expandedQ, setExpandedQ] = useState(null);
  const handleTextExtracted = (text) => { setResumeText(text); localStorage.setItem("resume_text", text); };
  const generate = async () => {
    if (!resumeText.trim()) { alert("Please upload or paste your resume first"); return; }
    setLoading(true);
    localStorage.setItem("resume_text", resumeText);
    try { const data = await api.post("/premium/interview-prep", { job_id: job.id, resume_text: resumeText }); setResult(data); }
    catch (e) { alert("Generation failed: " + e.message); }
    setLoading(false);
  };
  const QCard = ({ q, index }) => (
    <div style={{ background: "#0f172a", borderRadius: 12, padding: 16, marginBottom: 10, border: "1px solid #334155", cursor: "pointer" }} onClick={() => setExpandedQ(expandedQ === index ? null : index)}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <div style={{ flex: 1 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6, flexWrap: "wrap" }}>
            <span style={{ color: "#e2e8f0", fontSize: 14, fontWeight: 600 }}>{q.question}</span>
            {q.difficulty && <span style={{ background: q.difficulty === "Hard" ? "#3a1a1a" : q.difficulty === "Medium" ? "#3a2200" : "#0a3728", color: q.difficulty === "Hard" ? "#ef4444" : q.difficulty === "Medium" ? "#f59e0b" : "#10b981", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 20 }}>{q.difficulty}</span>}
          </div>
          {q.tip && <div style={{ color: "#64748b", fontSize: 12 }}>💡 {q.tip}</div>}
        </div>
        <span style={{ color: "#64748b", fontSize: 18 }}>{expandedQ === index ? "▲" : "▼"}</span>
      </div>
      {expandedQ === index && q.suggested_answer && (
        <div style={{ marginTop: 12, padding: 12, background: "#16213e", borderRadius: 10, color: "#94a3b8", fontSize: 13, lineHeight: 1.7, borderLeft: "3px solid #3b82f6" }}>
          <div style={{ color: "#3b82f6", fontWeight: 700, fontSize: 11, marginBottom: 6, textTransform: "uppercase" }}>Suggested Answer</div>
          {q.suggested_answer}
        </div>
      )}
    </div>
  );
  const tabs = [{ id: "technical", label: "🔧 Technical", data: result?.technical_questions }, { id: "behavioral", label: "🧠 Behavioral", data: result?.behavioral_questions }, { id: "company", label: "🏢 Company", data: result?.company_questions }];
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.85)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "#16213e", borderRadius: 20, padding: 28, width: "100%", maxWidth: 750, maxHeight: "90vh", overflowY: "auto", border: "1px solid #1e3a5f" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>🎤 Interview Prep</h2>
          <button onClick={onClose} style={{ background: "none", border: "none", color: "#64748b", fontSize: 24, cursor: "pointer" }}>✕</button>
        </div>
        <p style={{ color: "#64748b", fontSize: 13, marginBottom: 20 }}>For: <strong style={{ color: "#e2e8f0" }}>{job.title}</strong> at <strong style={{ color: "#3b82f6" }}>{job.company}</strong></p>
        {!result ? (
          <>
            <ResumeUploader onTextExtracted={handleTextExtracted} currentText={resumeText} />
            <textarea value={resumeText} onChange={e => { setResumeText(e.target.value); localStorage.setItem("resume_text", e.target.value); }} rows={7}
              placeholder="Upload your resume above, or paste text here..."
              style={{ width: "100%", padding: "12px", borderRadius: 10, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 13, resize: "vertical", boxSizing: "border-box", outline: "none" }} />
            <button onClick={generate} disabled={loading} style={{ width: "100%", marginTop: 16, padding: "14px", background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", borderRadius: 12, fontSize: 15, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1 }}>
              {loading ? "⏳ Generating questions..." : "🎤 Generate Interview Questions"}
            </button>
          </>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
              {tabs.map(t => <button key={t.id} onClick={() => { setActiveTab(t.id); setExpandedQ(null); }} style={{ padding: "8px 16px", borderRadius: 10, border: `1px solid ${activeTab === t.id ? "#3b82f6" : "#334155"}`, background: activeTab === t.id ? "#1e3a5f" : "transparent", color: activeTab === t.id ? "#3b82f6" : "#64748b", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>{t.label}</button>)}
            </div>
            {tabs.map(t => activeTab === t.id && <div key={t.id}>{(t.data || []).map((q, i) => <QCard key={i} q={q} index={i} />)}</div>)}
            {result.questions_to_ask && <div style={{ background: "#0f172a", borderRadius: 12, padding: 16, marginTop: 16, marginBottom: 16 }}><div style={{ color: "#8b5cf6", fontWeight: 700, marginBottom: 10, fontSize: 13 }}>❓ Ask the Interviewer</div>{result.questions_to_ask.map((q, i) => <div key={i} style={{ color: "#94a3b8", fontSize: 13, marginBottom: 6, paddingLeft: 12, borderLeft: "2px solid #8b5cf6" }}>{q}</div>)}</div>}
            <button onClick={() => { setResult(null); setExpandedQ(null); }} style={{ width: "100%", padding: "12px", background: "#1e3a5f", color: "#94a3b8", border: "none", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>← Generate Again</button>
          </>
        )}
      </div>
    </div>
  );
}

// ── Email Notifications ───────────────────────────────────────
function EmailNotifications({ showToast }) {
  const [form, setForm] = useState({ email: "", notify_new_jobs: true, notify_interviews: true, smtp_email: "", smtp_password: "" });
  const [sending, setSending] = useState(false);
  const inputStyle = { width: "100%", padding: "10px 14px", borderRadius: 10, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 14, boxSizing: "border-box", outline: "none" };
  const testEmail = async () => {
    if (!form.email || !form.smtp_email || !form.smtp_password) { showToast("Fill in all email fields first", true); return; }
    setSending(true);
    try { const data = await api.post("/features/send-test-email", form); showToast("✅ " + data.message); }
    catch (e) { showToast(e.message, true); }
    setSending(false);
  };
  return (
    <div style={{ maxWidth: 700 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>📧 Email Notifications</h2>
      <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>Get notified about new jobs and interviews</p>
      <div style={{ background: "#16213e", borderRadius: 16, padding: 20, border: "1px solid #1e3a5f", marginBottom: 20 }}>
        <h3 style={{ color: "#e2e8f0", fontSize: 15, fontWeight: 700, marginBottom: 16, marginTop: 0 }}>📬 Notification Preferences</h3>
        {[{ label: "New job matches found", field: "notify_new_jobs", desc: "Get notified when new jobs match your profile" }, { label: "Interview reminders", field: "notify_interviews", desc: "Remind me before scheduled interviews" }].map(item => (
          <div key={item.field} style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 16, padding: "14px 16px", background: "#0f172a", borderRadius: 12, border: "1px solid #334155" }}>
            <div onClick={() => setForm(p => ({ ...p, [item.field]: !p[item.field] }))} style={{ width: 44, height: 24, borderRadius: 12, cursor: "pointer", background: form[item.field] ? "#10b981" : "#334155", position: "relative", transition: "background 0.2s", flexShrink: 0 }}>
              <div style={{ width: 18, height: 18, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: form[item.field] ? 23 : 3, transition: "left 0.2s" }} />
            </div>
            <div><div style={{ color: "#e2e8f0", fontSize: 14, fontWeight: 600 }}>{item.label}</div><div style={{ color: "#64748b", fontSize: 12 }}>{item.desc}</div></div>
          </div>
        ))}
      </div>
      <div style={{ background: "#16213e", borderRadius: 16, padding: 20, border: "1px solid #1e3a5f", marginBottom: 20 }}>
        <h3 style={{ color: "#e2e8f0", fontSize: 15, fontWeight: 700, marginBottom: 4, marginTop: 0 }}>⚙️ Gmail Setup</h3>
        <p style={{ color: "#64748b", fontSize: 13, marginBottom: 16 }}>Use Gmail App Password. <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noopener noreferrer" style={{ color: "#3b82f6" }}>Get App Password →</a></p>
        {[{ label: "Send notifications to", field: "email", placeholder: "you@gmail.com", type: "email" }, { label: "Gmail sender address", field: "smtp_email", placeholder: "sender@gmail.com", type: "email" }, { label: "Gmail App Password", field: "smtp_password", placeholder: "xxxx xxxx xxxx xxxx", type: "password" }].map(({ label, field, placeholder, type }) => (
          <div key={field} style={{ marginBottom: 16 }}>
            <label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</label>
            <input type={type} value={form[field]} placeholder={placeholder} onChange={e => setForm(p => ({ ...p, [field]: e.target.value }))} style={inputStyle} />
          </div>
        ))}
        <button onClick={testEmail} disabled={sending} style={{ width: "100%", padding: "12px 24px", background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, fontSize: 15, fontWeight: 700, cursor: sending ? "not-allowed" : "pointer", opacity: sending ? 0.7 : 1 }}>
          {sending ? "⏳ Sending..." : "📧 Send Test Email"}
        </button>
      </div>
    </div>
  );
}

// ── Analytics ─────────────────────────────────────────────────
function AnalyticsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { api.get("/premium/analytics").then(setData).catch(console.error).finally(() => setLoading(false)); }, []);
  if (loading) return <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>⏳ Loading...</div>;
  if (!data) return <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>Could not load analytics</div>;
  const maxCompany = Math.max(...(data.top_companies.map(c => c.count) || [1]), 1);
  const statusData = [{ label: "Applied", value: data.status_breakdown.applied, color: "#3b82f6" }, { label: "Interview", value: data.status_breakdown.interview, color: "#10b981" }, { label: "Offer", value: data.status_breakdown.offer, color: "#f59e0b" }, { label: "Rejected", value: data.status_breakdown.rejected, color: "#ef4444" }, { label: "Pending", value: data.status_breakdown.pending, color: "#64748b" }];
  return (
    <div>
      <h2 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 8px" }}>📈 Analytics</h2>
      <p style={{ color: "#64748b", margin: "0 0 24px", fontSize: 14 }}>Your job search performance</p>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
        {[{ icon: "📤", label: "Total Applied", value: data.total_applications, color: "#3b82f6" }, { icon: "📬", label: "Response Rate", value: `${data.response_rate}%`, color: "#10b981" }, { icon: "🎯", label: "Avg Match", value: `${data.avg_match_score}%`, color: "#8b5cf6" }, { icon: "🎤", label: "Interviews", value: data.status_breakdown.interview, color: "#f59e0b" }].map(m => (
          <div key={m.label} style={{ background: "#16213e", borderRadius: 16, padding: "20px 24px", flex: 1, minWidth: 130, border: "1px solid #1e3a5f" }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>{m.icon}</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: m.color }}>{m.value}</div>
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>{m.label}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <div style={{ background: "#16213e", borderRadius: 16, padding: 20, border: "1px solid #1e3a5f" }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 13, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Status Breakdown</h3>
          {statusData.map(s => (<div key={s.label} style={{ marginBottom: 12 }}><div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}><span style={{ color: "#e2e8f0", fontSize: 13 }}>{s.label}</span><span style={{ color: s.color, fontWeight: 700, fontSize: 13 }}>{s.value}</span></div><div style={{ height: 6, background: "#0f172a", borderRadius: 3, overflow: "hidden" }}><div style={{ height: "100%", width: `${data.total_applications > 0 ? (s.value / data.total_applications * 100) : 0}%`, background: s.color, borderRadius: 3 }} /></div></div>))}
        </div>
        <div style={{ background: "#16213e", borderRadius: 16, padding: 20, border: "1px solid #1e3a5f" }}>
          <h3 style={{ margin: "0 0 16px", fontSize: 13, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>Top Companies</h3>
          {data.top_companies.length === 0 ? <div style={{ color: "#475569", fontSize: 13, textAlign: "center", padding: "20px 0" }}>No applications yet</div> : data.top_companies.map(c => (<div key={c.company} style={{ marginBottom: 12 }}><div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}><span style={{ color: "#e2e8f0", fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "70%" }}>{c.company}</span><span style={{ color: "#3b82f6", fontWeight: 700, fontSize: 13 }}>{c.count}</span></div><div style={{ height: 6, background: "#0f172a", borderRadius: 3, overflow: "hidden" }}><div style={{ height: "100%", width: `${c.count / maxCompany * 100}%`, background: "#3b82f6", borderRadius: 3 }} /></div></div>))}
        </div>
      </div>
      {data.insights.length > 0 && <div style={{ background: "#16213e", borderRadius: 16, padding: 20, border: "1px solid #1e3a5f" }}><h3 style={{ margin: "0 0 16px", fontSize: 13, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>💡 Insights</h3>{data.insights.map((insight, i) => <div key={i} style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 10, padding: "12px 14px", borderRadius: 10, background: insight.type === "success" ? "#0a372820" : "#1e3a5f20" }}><span>{insight.type === "success" ? "✅" : insight.type === "warning" ? "⚠️" : "ℹ️"}</span><span style={{ color: "#e2e8f0", fontSize: 13 }}>{insight.message}</span></div>)}</div>}
    </div>
  );
}

// ── Job Card with Tailor button ───────────────────────────────
function JobCard({ job, onApply, onIgnore, applying, applied, ignored, onATS, onCoverLetter, onInterviewPrep, onTailor }) {
  const score = job.match_score || 0;
  const scoreColor = score >= 0.8 ? "#10b981" : score >= 0.6 ? "#f59e0b" : "#64748b";
  const [expanded, setExpanded] = useState(false);
  if (ignored) return null;
  return (
    <div style={{ background: "#16213e", borderRadius: 16, padding: "20px 24px", border: "1px solid #1e3a5f", marginBottom: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700, fontSize: 16, color: "#e2e8f0" }}>{job.title}</span>
            {score > 0 && <span style={{ background: scoreColor + "25", color: scoreColor, fontSize: 11, fontWeight: 700, padding: "2px 10px", borderRadius: 20, border: `1px solid ${scoreColor}40` }}>{Math.round(score * 100)}% match</span>}
            {applied && <span style={{ background: "#0a3728", color: "#10b981", fontSize: 11, fontWeight: 600, padding: "2px 10px", borderRadius: 20 }}>✓ Applied</span>}
          </div>
          <div style={{ color: "#94a3b8", fontSize: 14, marginBottom: 4 }}>
            <strong style={{ color: "#cbd5e1" }}>{job.company}</strong>
            {job.location && <span> · 📍 {job.location}</span>}
            {job.job_type && <span> · {job.job_type}</span>}
          </div>
          {job.salary_min && <div style={{ color: "#10b981", fontSize: 13, fontWeight: 600, marginTop: 4 }}>💰 ₹{(job.salary_min / 100000).toFixed(1)}L – ₹{((job.salary_max || job.salary_min) / 100000).toFixed(1)}L/yr</div>}
          {job.description && (
            <div style={{ color: "#64748b", fontSize: 13, marginTop: 8, lineHeight: 1.6 }}>
              {expanded ? job.description.slice(0, 500) : job.description.slice(0, 120)}
              {job.description.length > 120 && <span onClick={() => setExpanded(!expanded)} style={{ color: "#3b82f6", cursor: "pointer", marginLeft: 6, fontSize: 12 }}>{expanded ? "Show less" : "...Read more"}</span>}
            </div>
          )}
          {/* AI Tools row */}
          <div style={{ display: "flex", gap: 6, marginTop: 12, flexWrap: "wrap" }}>
            <button onClick={() => onATS(job)} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 8, background: "#1e3a5f", color: "#3b82f6", border: "1px solid #3b82f640", cursor: "pointer", fontWeight: 600 }}>🎯 ATS Score</button>
            <button onClick={() => onTailor(job)} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 8, background: "#3a2200", color: "#f59e0b", border: "1px solid #f59e0b40", cursor: "pointer", fontWeight: 600 }}>✨ Tailor Resume</button>
            <button onClick={() => onCoverLetter(job)} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 8, background: "#2e1a5e", color: "#8b5cf6", border: "1px solid #8b5cf640", cursor: "pointer", fontWeight: 600 }}>✍️ Cover Letter</button>
            <button onClick={() => onInterviewPrep(job)} style={{ fontSize: 11, padding: "4px 10px", borderRadius: 8, background: "#0a3728", color: "#10b981", border: "1px solid #10b98140", cursor: "pointer", fontWeight: 600 }}>🎤 Interview Prep</button>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, flexShrink: 0 }}>
          <a href={job.apply_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: "#94a3b8", textDecoration: "none", padding: "8px 14px", border: "1px solid #334155", borderRadius: 10, textAlign: "center", whiteSpace: "nowrap" }}>🔗 View</a>
          {!applied ? (
            <>
              <button onClick={() => onTailor(job)}
                style={{ fontSize: 12, color: "#fff", background: "linear-gradient(135deg, #f59e0b, #d97706)", border: "none", borderRadius: 10, padding: "8px 14px", cursor: "pointer", whiteSpace: "nowrap", fontWeight: 700 }}>
                ✨ Smart Apply
              </button>
              <button onClick={() => onApply(job.id)} disabled={applying === job.id}
                style={{ fontSize: 12, color: "#94a3b8", background: "transparent", border: "1px solid #334155", borderRadius: 10, padding: "8px 14px", cursor: applying === job.id ? "not-allowed" : "pointer", whiteSpace: "nowrap", fontWeight: 600 }}>
                {applying === job.id ? "⏳..." : "Quick Apply"}
              </button>
              <button onClick={() => onIgnore(job.id)} style={{ fontSize: 12, color: "#64748b", background: "transparent", border: "1px solid #1e293b", borderRadius: 10, padding: "8px 14px", cursor: "pointer", whiteSpace: "nowrap" }}>❌ Ignore</button>
            </>
          ) : <div style={{ fontSize: 11, color: "#10b981", fontWeight: 600, textAlign: "center" }}>✓ Applied</div>}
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
      <td style={{ padding: "14px 16px" }}><select value={app.status} onChange={e => onStatusChange(app.id, e.target.value)} style={{ background: meta.bg, color: meta.color, border: `1px solid ${meta.color}50`, borderRadius: 20, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{Object.entries(STATUS_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></td>
      <td style={{ padding: "14px 16px", color: "#64748b", fontSize: 13 }}>{app.applied_at ? new Date(app.applied_at).toLocaleDateString("en-IN") : "—"}</td>
      <td style={{ padding: "14px 16px", color: "#3b82f6", fontSize: 13, fontWeight: 600 }}>{app.match_score ? `${Math.round(app.match_score * 100)}%` : "—"}</td>
    </tr>
  );
}

function ProfileForm({ onSave }) {
  const [form, setForm] = useState({ phone: "", location: "", linkedin_url: "", github_url: "", headline: "", summary: "", years_experience: "", skills: "", education_degree: "", education_institution: "", current_title: "", current_company: "" });
  const [saving, setSaving] = useState(false);
  const [resumeUploaded, setResumeUploaded] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    api.get("/profile/").then(data => { setForm({ phone: data.phone || "", location: data.location || "", linkedin_url: data.linkedin_url || "", github_url: data.github_url || "", headline: data.headline || "", summary: data.summary || "", years_experience: data.years_experience || "", skills: (data.skills || []).join(", "), education_degree: data.education?.[0]?.degree || "", education_institution: data.education?.[0]?.institution || "", current_title: data.experience?.[0]?.title || "", current_company: data.experience?.[0]?.company || "" }); }).catch(() => {});
    api.get("/features/resume-text").then(data => { if (data.found) setResumeUploaded(true); }).catch(() => {});
  }, []);

  const inputStyle = { width: "100%", padding: "10px 14px", borderRadius: 10, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 14, boxSizing: "border-box", outline: "none" };

  const handleResumeUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { const data = await api.upload("/features/upload-resume-pdf", file); if (data.success) { setResumeUploaded(true); onSave("✅ Resume uploaded successfully!"); } }
    catch (err) { onSave("Upload failed: " + err.message, true); }
  };

  const save = async () => {
    setSaving(true);
    try { await api.put("/profile/", { phone: form.phone, location: form.location, linkedin_url: form.linkedin_url, github_url: form.github_url, headline: form.headline, summary: form.summary, years_experience: parseFloat(form.years_experience) || 0, skills: form.skills.split(",").map(s => s.trim()).filter(Boolean), education: form.education_degree ? [{ degree: form.education_degree, institution: form.education_institution, year: 2023 }] : [], experience: form.current_title ? [{ title: form.current_title, company: form.current_company, start_date: "2022-01", end_date: "Present" }] : [] }); onSave("✅ Profile saved!"); }
    catch (e) { onSave(e.message, true); }
    setSaving(false);
  };

  return (
    <div style={{ maxWidth: 700 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>My Profile</h2>
      <p style={{ color: "#64748b", marginBottom: 24, fontSize: 14 }}>Complete your profile for better job matches</p>
      <div style={{ background: "#16213e", borderRadius: 16, padding: 20, border: `1px solid ${resumeUploaded ? "#10b981" : "#1e3a5f"}`, marginBottom: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: "#e2e8f0" }}>📄 Resume Upload</h3>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#64748b" }}>Required for ATS scanning, resume tailoring, cover letters and interview prep</p>
          </div>
          {resumeUploaded && <span style={{ color: "#10b981", fontSize: 13, fontWeight: 700 }}>✅ Uploaded</span>}
        </div>
        <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt" onChange={handleResumeUpload} style={{ display: "none" }} />
        <button onClick={() => fileRef.current.click()} style={{ padding: "10px 20px", borderRadius: 10, background: resumeUploaded ? "#0a3728" : "linear-gradient(135deg, #3b82f6, #6366f1)", color: resumeUploaded ? "#10b981" : "#fff", border: "none", cursor: "pointer", fontSize: 14, fontWeight: 700 }}>
          {resumeUploaded ? "📄 Upload New Resume" : "📄 Upload Resume PDF/Word"}
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px 24px", marginBottom: 16 }}>
        {[["Phone Number", "phone", "+91-9876543210"], ["City / Location", "location", "Hyderabad, India"], ["Current Job Title", "current_title", "Software Developer"], ["Current Company", "current_company", "Company Name"], ["Years of Experience", "years_experience", "2"], ["Education Degree", "education_degree", "B.Tech Computer Science"], ["University / College", "education_institution", "Your University"], ["LinkedIn URL", "linkedin_url", "https://linkedin.com/in/yourname"]].map(([label, field, placeholder]) => (
          <div key={field}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</label><input value={form[field]} placeholder={placeholder} onChange={e => setForm(p => ({ ...p, [field]: e.target.value }))} style={inputStyle} /></div>
        ))}
      </div>
      <div style={{ marginBottom: 16 }}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>Professional Headline</label><input value={form.headline} placeholder="Python Developer | FastAPI | AWS | 3 years experience" onChange={e => setForm(p => ({ ...p, headline: e.target.value }))} style={inputStyle} /></div>
      <div style={{ marginBottom: 16 }}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>About Me</label><textarea value={form.summary} rows={3} placeholder="Brief description of your background..." onChange={e => setForm(p => ({ ...p, summary: e.target.value }))} style={{ ...inputStyle, resize: "vertical" }} /></div>
      <div style={{ marginBottom: 24 }}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>My Skills (comma separated)</label><input value={form.skills} placeholder="Python, JavaScript, React, SQL, FastAPI, Docker" onChange={e => setForm(p => ({ ...p, skills: e.target.value }))} style={inputStyle} /></div>
      <button onClick={save} disabled={saving} style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 32px", fontSize: 15, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}>{saving ? "Saving..." : "💾 Save My Profile"}</button>
    </div>
  );
}

function PreferencesForm({ onSave }) {
  const [form, setForm] = useState({ roles: "", locations: "", min_salary: "", auto_apply: false, max_daily: "10", min_score: "20" });
  const [saving, setSaving] = useState(false);
  useEffect(() => { api.get("/profile/preferences").then(data => { setForm({ roles: (data.desired_roles || []).join(", "), locations: (data.desired_locations || []).join(", "), min_salary: data.min_salary || "", auto_apply: data.auto_apply_enabled || false, max_daily: String(data.max_daily_applications || 10), min_score: String(Math.round((data.min_match_score || 0.2) * 100)) }); }).catch(() => {}); }, []);
  const save = async () => {
    setSaving(true);
    try { await api.put("/profile/preferences", { desired_roles: form.roles.split(",").map(s => s.trim()).filter(Boolean), desired_locations: form.locations.split(",").map(s => s.trim()).filter(Boolean), min_salary: form.min_salary ? parseInt(form.min_salary) : null, job_types: ["full-time"], min_match_score: parseInt(form.min_score) / 100, auto_apply_enabled: form.auto_apply, max_daily_applications: parseInt(form.max_daily) || 10, sources: ["adzuna", "indeed"] }); onSave("✅ Preferences saved!"); }
    catch (e) { onSave(e.message, true); }
    setSaving(false);
  };
  const inputStyle = { width: "100%", padding: "10px 14px", borderRadius: 10, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 14, boxSizing: "border-box", outline: "none" };
  return (
    <div style={{ maxWidth: 700 }}>
      <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>Job Preferences</h2>
      <p style={{ color: "#64748b", marginBottom: 24, fontSize: 14 }}>Tell the AI what kind of job you are looking for</p>
      {[{ label: "Job Titles I Want", field: "roles", placeholder: "Software Engineer, Python Developer" }, { label: "Preferred Locations", field: "locations", placeholder: "Hyderabad, Bangalore, Remote" }, { label: "Minimum Salary (₹/year)", field: "min_salary", placeholder: "500000" }].map(({ label, field, placeholder }) => (
        <div key={field} style={{ marginBottom: 20 }}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</label><input value={form[field]} placeholder={placeholder} onChange={e => setForm(p => ({ ...p, [field]: e.target.value }))} style={inputStyle} /></div>
      ))}
      <div style={{ marginBottom: 20 }}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>Minimum Match Quality: {form.min_score}%</label><input type="range" min="10" max="90" value={form.min_score} onChange={e => setForm(p => ({ ...p, min_score: e.target.value }))} style={{ width: "100%", accentColor: "#3b82f6" }} /><div style={{ display: "flex", justifyContent: "space-between", color: "#475569", fontSize: 12, marginTop: 4 }}><span>Show all</span><span>Best matches only</span></div></div>
      <div style={{ marginBottom: 20 }}><label style={{ display: "block", color: "#94a3b8", fontSize: 11, fontWeight: 600, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>Max Applications Per Day</label><input type="number" min="1" max="50" value={form.max_daily} onChange={e => setForm(p => ({ ...p, max_daily: e.target.value }))} style={{ ...inputStyle, width: 120 }} /></div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 28, padding: "16px 20px", background: "#0f172a", borderRadius: 14, border: "1px solid #334155" }}>
        <div onClick={() => setForm(p => ({ ...p, auto_apply: !p.auto_apply }))} style={{ width: 48, height: 26, borderRadius: 13, cursor: "pointer", background: form.auto_apply ? "#10b981" : "#334155", position: "relative", transition: "background 0.2s", flexShrink: 0 }}><div style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", position: "absolute", top: 3, left: form.auto_apply ? 25 : 3, transition: "left 0.2s" }} /></div>
        <div><div style={{ color: "#e2e8f0", fontSize: 15, fontWeight: 700 }}>🤖 Auto-Apply Mode</div><div style={{ color: "#64748b", fontSize: 13, marginTop: 2 }}>AI automatically applies to matching jobs</div></div>
      </div>
      <button onClick={save} disabled={saving} style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 32px", fontSize: 15, fontWeight: 700, cursor: saving ? "not-allowed" : "pointer", opacity: saving ? 0.7 : 1 }}>{saving ? "Saving..." : "💾 Save Preferences"}</button>
    </div>
  );
}

// ── MAIN APP ──────────────────────────────────────────────────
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
  const [ignoredIds, setIgnoredIds] = useState(new Set());
  const [atsJob, setAtsJob] = useState(null);
  const [coverLetterJob, setCoverLetterJob] = useState(null);
  const [interviewJob, setInterviewJob] = useState(null);
  const [tailorJob, setTailorJob] = useState(null);

  const showToast = (msg, isError = false) => setToast({ msg, type: isError ? "error" : "success" });

  const loadJobs = useCallback(async () => {
    try {
      let j = await api.get("/jobs/matched?limit=50&min_score=0.1").catch(() => []);
      if (!j || j.length === 0) j = await api.get("/jobs/all?limit=50").catch(() => []);
      setJobs(j || []);
    } catch (e) { console.error(e); }
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const a = await api.get("/applications/").catch(() => []);
      const apps = a || [];
      setApplications(apps);
      setAppliedIds(new Set(apps.map(ap => ap.job_id)));
      api.get("/dashboard/stats").then(s => setStats(s)).catch(() => {
        setStats({ applied: apps.filter(a => a.status === "applied").length, interview: apps.filter(a => a.status === "interview").length, offer: apps.filter(a => a.status === "offer").length, rejected: apps.filter(a => a.status === "rejected").length, total_applications: apps.length, response_rate: 0 });
      });
      await loadJobs();
    } catch (e) { console.error(e); }
  }, [token, loadJobs]);

  useEffect(() => { load(); }, [load]);

  const login = async () => {
    try {
      if (loginForm.mode === "register") await api.post("/auth/register", { email: loginForm.email, password: loginForm.password, full_name: loginForm.name });
      const data = await api.post("/auth/login", { email: loginForm.email, password: loginForm.password });
      localStorage.setItem("jat", data.access_token);
      setToken(data.access_token);
      showToast(`Welcome, ${data.full_name}! 👋`);
    } catch (e) { showToast(e.message, true); }
  };

  const collectJobs = async () => {
    setCollecting(true);
    showToast("🔍 Searching for fresh jobs... 60 seconds");
    try {
      await api.post("/jobs/collect", {});
      setTimeout(async () => { await loadJobs(); setCollecting(false); showToast("✅ Jobs updated!"); }, 60000);
    } catch (e) { showToast(e.message, true); setCollecting(false); }
  };

  const applyToJob = async (jobId) => {
    setApplying(jobId);
    try {
      await api.post("/applications/submit", { job_id: jobId, mode: "semi-auto" });
      showToast("✅ Form auto-filled! Review and submit in your browser.");
      setAppliedIds(prev => new Set([...prev, jobId]));
      load();
    } catch (e) { showToast(e.message, true); }
    setApplying(null);
  };

  const ignoreJob = (jobId) => { setIgnoredIds(prev => new Set([...prev, jobId])); showToast("Job hidden."); };
  const updateStatus = async (appId, status) => { try { await api.patch(`/applications/${appId}/status`, { status }); load(); } catch (e) { showToast(e.message, true); } };
  const logout = () => { localStorage.removeItem("jat"); setToken(null); setStats(null); setJobs([]); };

  if (!token) {
    const isReg = loginForm.mode === "register";
    const inputStyle = { width: "100%", padding: "12px 16px", borderRadius: 12, background: "#0f172a", border: "1px solid #334155", color: "#e2e8f0", fontSize: 15, marginBottom: 12, outline: "none", boxSizing: "border-box" };
    return (
      <div style={{ minHeight: "100vh", background: "#0a0f1e", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ background: "#16213e", borderRadius: 24, padding: "48px 40px", width: "100%", maxWidth: 420, border: "1px solid #1e3a5f", boxShadow: "0 32px 64px rgba(0,0,0,0.5)" }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <div style={{ fontSize: 52, marginBottom: 12 }}>⚡</div>
            <h1 style={{ fontSize: 28, fontWeight: 800, color: "#e2e8f0", margin: 0 }}>JobBot AI</h1>
            <p style={{ color: "#64748b", fontSize: 14, margin: "8px 0 0" }}>{isReg ? "Create your free account" : "Your AI-powered job search assistant"}</p>
          </div>
          {isReg && <input placeholder="Your full name" value={loginForm.name} onChange={e => setLoginForm(p => ({ ...p, name: e.target.value }))} style={inputStyle} />}
          <input type="email" placeholder="Email address" value={loginForm.email} onChange={e => setLoginForm(p => ({ ...p, email: e.target.value }))} style={inputStyle} />
          <input type="password" placeholder="Password" value={loginForm.password} onChange={e => setLoginForm(p => ({ ...p, password: e.target.value }))} onKeyDown={e => e.key === "Enter" && login()} style={{ ...inputStyle, marginBottom: 20 }} />
          <button onClick={login} style={{ width: "100%", padding: "14px", fontSize: 16, fontWeight: 700, background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, cursor: "pointer", marginBottom: 16 }}>
            {isReg ? "Create Account →" : "Sign In →"}
          </button>
          <p style={{ textAlign: "center", color: "#64748b", fontSize: 14, margin: 0 }}>
            {isReg ? "Already have an account? " : "New here? "}
            <span onClick={() => setLoginForm(p => ({ ...p, mode: isReg ? "login" : "register" }))} style={{ color: "#3b82f6", cursor: "pointer", fontWeight: 600 }}>{isReg ? "Sign In" : "Create Account"}</span>
          </p>
        </div>
        {toast && <Toast {...toast} onClose={() => setToast(null)} />}
      </div>
    );
  }

  const visibleJobs = jobs.filter(j => !ignoredIds.has(j.id));
  const tabs = [
    { id: "dashboard", icon: "📊", label: "Overview" },
    { id: "jobs",      icon: "🔍", label: `Find Jobs${jobs.length > 0 ? ` (${visibleJobs.length})` : ""}` },
    { id: "applied",   icon: "📋", label: `Applications${applications.length > 0 ? ` (${applications.length})` : ""}` },
    { id: "analytics", icon: "📈", label: "Analytics" },
    { id: "email",     icon: "📧", label: "Email Alerts" },
    { id: "profile",   icon: "👤", label: "My Profile" },
    { id: "prefs",     icon: "⚙️", label: "Preferences" },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "#0a0f1e", fontFamily: "system-ui, sans-serif", color: "#e2e8f0" }}>
      {atsJob && <ATSScanner job={atsJob} onClose={() => setAtsJob(null)} />}
      {coverLetterJob && <CoverLetterModal job={coverLetterJob} onClose={() => setCoverLetterJob(null)} />}
      {interviewJob && <InterviewPrepModal job={interviewJob} onClose={() => setInterviewJob(null)} />}
      {tailorJob && <ResumeTailorModal job={tailorJob} onClose={() => setTailorJob(null)} onApplyAfterTailor={applyToJob} />}

      <nav style={{ background: "#16213e", borderBottom: "1px solid #1e3a5f", padding: "0 16px", display: "flex", alignItems: "center", height: 60, gap: 2, position: "sticky", top: 0, zIndex: 100, overflowX: "auto" }}>
        <span style={{ fontWeight: 800, fontSize: 18, color: "#3b82f6", marginRight: 12, whiteSpace: "nowrap" }}>⚡ JobBot</span>
        {tabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} style={{ background: tab === t.id ? "#0f172a" : "none", border: "none", cursor: "pointer", color: tab === t.id ? "#3b82f6" : "#64748b", padding: "8px 10px", borderRadius: 10, fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
            {t.icon} {t.label}
          </button>
        ))}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexShrink: 0 }}>
          <button onClick={collectJobs} disabled={collecting} style={{ fontSize: 12, padding: "8px 14px", borderRadius: 10, background: collecting ? "#1e3a5f" : "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", cursor: collecting ? "not-allowed" : "pointer", fontWeight: 600, whiteSpace: "nowrap" }}>
            {collecting ? "⏳..." : "🔄 Find Jobs"}
          </button>
          <button onClick={logout} style={{ fontSize: 12, padding: "8px 12px", borderRadius: 10, background: "#1e3a5f", color: "#94a3b8", border: "none", cursor: "pointer" }}>Sign Out</button>
        </div>
      </nav>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "24px 20px" }}>

        {tab === "dashboard" && (
          <>
            <h2 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 6px" }}>Welcome back! 👋</h2>
            <p style={{ color: "#64748b", margin: "0 0 24px", fontSize: 14 }}>Your AI job search assistant</p>
            {stats ? (
              <>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 24 }}>
                  {[{ icon: "📤", label: "Applied", value: stats.applied || 0, color: "#3b82f6" }, { icon: "🎤", label: "Interviews", value: stats.interview || 0, color: "#10b981" }, { icon: "🎁", label: "Offers", value: stats.offer || 0, color: "#f59e0b" }, { icon: "🔍", label: "Jobs Found", value: jobs.length, color: "#8b5cf6" }].map(m => (
                    <div key={m.label} style={{ background: "#16213e", borderRadius: 16, padding: "20px 24px", flex: 1, minWidth: 130, border: "1px solid #1e3a5f" }}>
                      <div style={{ fontSize: 24, marginBottom: 8 }}>{m.icon}</div>
                      <div style={{ fontSize: 28, fontWeight: 800, color: m.color }}>{m.value}</div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.08em" }}>{m.label}</div>
                    </div>
                  ))}
                </div>
                <p style={{ color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>AI Tools</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12, marginBottom: 24 }}>
                  {[
                    { icon: "✨", title: "Smart Apply", desc: "Tailor resume + apply", color: "#f59e0b", action: () => { if (jobs[0]) setTailorJob(jobs[0]); else showToast("Find jobs first!", true); } },
                    { icon: "🎯", title: "ATS Scanner", desc: "Score resume vs job", color: "#3b82f6", action: () => { if (jobs[0]) setAtsJob(jobs[0]); else showToast("Find jobs first!", true); } },
                    { icon: "✍️", title: "Cover Letter", desc: "AI writes it for you", color: "#8b5cf6", action: () => { if (jobs[0]) setCoverLetterJob(jobs[0]); else showToast("Find jobs first!", true); } },
                    { icon: "🎤", title: "Interview Prep", desc: "Practice Q&A", color: "#10b981", action: () => { if (jobs[0]) setInterviewJob(jobs[0]); else showToast("Find jobs first!", true); } },
                    { icon: "📈", title: "Analytics", desc: "Job search stats", color: "#06b6d4", action: () => setTab("analytics") },
                    { icon: "🔄", title: "Search Jobs", desc: "Find fresh listings", color: "#10b981", action: collectJobs },
                  ].map(card => (
                    <div key={card.title} onClick={card.action} style={{ background: "#16213e", borderRadius: 14, padding: "16px", border: "1px solid #1e3a5f", cursor: "pointer", transition: "border-color 0.2s" }}
                      onMouseEnter={e => e.currentTarget.style.borderColor = card.color}
                      onMouseLeave={e => e.currentTarget.style.borderColor = "#1e3a5f"}>
                      <div style={{ fontSize: 24, marginBottom: 8 }}>{card.icon}</div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: "#e2e8f0", marginBottom: 4 }}>{card.title}</div>
                      <div style={{ fontSize: 11, color: "#64748b" }}>{card.desc}</div>
                    </div>
                  ))}
                </div>
                {applications.length > 0 && (
                  <>
                    <p style={{ color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>Recent Applications</p>
                    <div style={{ background: "#16213e", borderRadius: 16, border: "1px solid #1e3a5f", overflow: "hidden" }}>
                      {applications.slice(0, 5).map(app => {
                        const meta = STATUS_META[app.status] || STATUS_META.pending;
                        return (
                          <div key={app.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 16px", borderBottom: "1px solid #1e3a5f" }}>
                            <div><div style={{ fontWeight: 600, fontSize: 14, color: "#e2e8f0" }}>{app.job?.title || `Job #${app.job_id}`}</div><div style={{ fontSize: 12, color: "#64748b" }}>{app.job?.company}</div></div>
                            <span style={{ background: meta.bg, color: meta.color, fontSize: 11, fontWeight: 700, padding: "3px 12px", borderRadius: 20 }}>{meta.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
                {applications.length === 0 && jobs.length === 0 && (
                  <div style={{ textAlign: "center", padding: "60px 20px", background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f" }}>
                    <div style={{ fontSize: 64, marginBottom: 16 }}>🚀</div>
                    <h3 style={{ color: "#e2e8f0", margin: "0 0 8px", fontSize: 20 }}>Ready to start?</h3>
                    <p style={{ color: "#64748b", marginBottom: 28, fontSize: 14 }}>Upload resume → Set preferences → Search jobs → Smart Apply!</p>
                    <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                      <button onClick={() => setTab("profile")} style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 24px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>👤 Set Up Profile →</button>
                      <button onClick={collectJobs} style={{ background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 24px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>🔍 Search Jobs →</button>
                    </div>
                  </div>
                )}
              </>
            ) : <div style={{ textAlign: "center", padding: 60, color: "#64748b" }}>⏳ Loading...</div>}
          </>
        )}

        {tab === "jobs" && (
          <>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>Jobs For You</h2>
                <p style={{ color: "#64748b", margin: "4px 0 0", fontSize: 14 }}>
                  {visibleJobs.length} jobs · Click <strong style={{ color: "#f59e0b" }}>✨ Smart Apply</strong> to tailor your resume first
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {ignoredIds.size > 0 && <button onClick={() => setIgnoredIds(new Set())} style={{ fontSize: 12, padding: "8px 14px", borderRadius: 10, background: "#1e3a5f", color: "#94a3b8", border: "none", cursor: "pointer" }}>Show ignored ({ignoredIds.size})</button>}
                <button onClick={collectJobs} disabled={collecting} style={{ background: "linear-gradient(135deg, #10b981, #059669)", color: "#fff", border: "none", borderRadius: 12, padding: "10px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                  {collecting ? "⏳ Searching..." : "🔄 Search Fresh Jobs"}
                </button>
              </div>
            </div>
            {visibleJobs.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>🔍</div>
                <h3 style={{ color: "#e2e8f0", margin: "0 0 8px" }}>No jobs found yet</h3>
                <button onClick={collectJobs} style={{ background: "linear-gradient(135deg, #3b82f6, #6366f1)", color: "#fff", border: "none", borderRadius: 12, padding: "12px 28px", fontSize: 15, fontWeight: 700, cursor: "pointer", marginTop: 16 }}>🔍 Search For Jobs Now</button>
              </div>
            ) : visibleJobs.map(job => (
              <JobCard key={job.id} job={job} onApply={applyToJob} onIgnore={ignoreJob} applying={applying}
                applied={appliedIds.has(job.id)} ignored={ignoredIds.has(job.id)}
                onATS={setAtsJob} onCoverLetter={setCoverLetterJob} onInterviewPrep={setInterviewJob} onTailor={setTailorJob} />
            ))}
          </>
        )}

        {tab === "applied" && (
          <>
            <h2 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 8px" }}>My Applications</h2>
            <p style={{ color: "#64748b", margin: "0 0 24px", fontSize: 14 }}>Track every job you applied to</p>
            {applications.length === 0 ? (
              <div style={{ textAlign: "center", padding: "60px 20px", background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
                <p style={{ color: "#64748b" }}>No applications yet. Go to Find Jobs and click ✨ Smart Apply!</p>
              </div>
            ) : (
              <div style={{ background: "#16213e", borderRadius: 20, border: "1px solid #1e3a5f", overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr style={{ background: "#0f172a" }}>{["Job Title", "Company", "Status", "Date Applied", "Match %"].map(h => <th key={h} style={{ padding: "14px 16px", textAlign: "left", color: "#64748b", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em" }}>{h}</th>)}</tr></thead>
                  <tbody>{applications.map(app => <ApplicationRow key={app.id} app={app} onStatusChange={updateStatus} />)}</tbody>
                </table>
              </div>
            )}
          </>
        )}

        {tab === "analytics" && <AnalyticsPage />}
        {tab === "email" && <EmailNotifications showToast={showToast} />}
        {tab === "profile" && <ProfileForm onSave={(msg, isErr) => { showToast(msg, isErr); if (!isErr) load(); }} />}
        {tab === "prefs" && <PreferencesForm onSave={(msg, isErr) => showToast(msg, isErr)} />}
      </div>
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
}
