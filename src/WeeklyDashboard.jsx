import { useState, useEffect, useMemo } from "react";
import { supabase } from "./supabaseClient";
import { Scorecard, ScaledCanvas, recordToStats, saveElementAsImage, safeName, getStatus } from "./Scorecard";
import { useCsrRoster } from "./csrRoster";

const DEFAULT_CSR_NAMES = [
  "ALPHE BALAKID","CEDRIC JOSH DENIEGA","CHYNNA TORNO","ERVIN ESCARDA",
  "FRANZGIAN CASTOR","JERALD BYRON CEPE","KATE VALEIZZE HOPE PEDARSE",
  "KENNETH ELBANBUENA","LANCE BORLADO","PRINCESS ALEYAH BORLADO",
  "RACHEL HATE","RAINE CHAVEZ","RAZEL HILA","RHEA MAE TUGADO",
  "ROXANNE SOLIS","VENICE CUATON","YANO HITOSIS","ANGELO PROVIDO",
];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKS = ["Week 1","Week 2","Week 3","Week 4"];

// ── Weekly wording ─────────────────────────────────────────────────────────────
function autoInsight(score) {
  if (score === null) return "Insufficient data for this week.";
  if (score >= 4.5) return "Exceptional performance this week! All KPIs are above target. Keep up the excellent work and continue setting the standard for the team.";
  if (score >= 4.0) return "Good performance this week. Keep up the good work and stay consistent. Focus on improving follow-ups and ESC to reach your full potential!";
  if (score >= 3.5) return "You're in the monitoring zone. Some KPIs need attention. Focus on consistency and discipline to move up to the Good tier next week.";
  if (score >= 3.0) return "Performance is below target this week. Immediate coaching and structured improvement plan is needed to get back on track.";
  return "Critical performance level. Urgent intervention required. Please coordinate with your Team Leader immediately for a coaching session.";
}

function autoActionPlan(score) {
  if (score === null) return "Enter this week's data to generate an action plan.";
  if (score >= 4.5) return "Continue your excellent practices and help mentor lower-performing team members.";
  if (score >= 4.0) return "Focus on your weakest KPI this week. Set a daily target and track your progress consistently.";
  if (score >= 3.5) return "Schedule a 1-on-1 with your TL. Review your call recordings and identify specific improvement areas.";
  return "Attend structured coaching sessions daily. Follow the improvement plan set by your Team Leader.";
}

// ── MAIN ───────────────────────────────────────────────────────────────────────
export default function WeeklyDashboard() {
  const [csrNames,      setCsrNames]      = useState(DEFAULT_CSR_NAMES);
  const [selectedCSR,   setSelectedCSR]   = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedWeek,  setSelectedWeek]  = useState("");
  const [monthRows, setMonthRows] = useState([]);   // every entry for this CSR + month
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(null);
  const [saving,    setSaving]    = useState(false);

  // Inactive CSRs stay viewable here (their history is kept), grouped at the bottom.
  const { allNames: rosterNames, isInactive } = useCsrRoster();
  const pickerNames = useMemo(
    () => Array.from(new Set([...csrNames, ...rosterNames])).sort((a, b) => a.localeCompare(b)),
    [csrNames, rosterNames]
  );

  useEffect(() => {
    let cancelled = false;

    const loadCSRNames = async () => {
      const { data, error: err } = await supabase
        .from("performance_entries")
        .select("csr_name")
        .not("csr_name", "is", null);

      if (err) {
        console.error("Unable to load CSR names:", err);
        return;
      }

      const dbNames = (data ?? [])
        .map(row => typeof row.csr_name === "string" ? row.csr_name.trim() : "")
        .filter(Boolean);

      if (!cancelled) {
        setCsrNames(prev =>
          Array.from(new Set([...prev, ...dbNames]))
            .sort((a, b) => a.localeCompare(b))
        );
      }
    };

    loadCSRNames();
    window.addEventListener("focus", loadCSRNames);

    return () => {
      cancelled = true;
      window.removeEventListener("focus", loadCSRNames);
    };
  }, []);

  // Fetch the whole month (one query) so the card can show all four weeks,
  // with the selected week highlighted.
  useEffect(() => {
    if (!selectedCSR || !selectedMonth || !selectedWeek) return;
    let cancelled = false;
    (async () => {
      setLoading(true); setError(null); setMonthRows([]);
      const { data, error: err } = await supabase
        .from("performance_entries").select("*")
        .eq("csr_name", selectedCSR).eq("month", selectedMonth)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (err) setError(err.message);
      else {
        setMonthRows(data || []);
        if (!(data || []).some(r => r.week === selectedWeek)) setError("No record found for this selection.");
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [selectedCSR, selectedMonth, selectedWeek]);

  // Latest entry per week (rows arrive newest first).
  const byWeek = useMemo(() => {
    const out = {};
    monthRows.forEach(r => { if (!out[r.week]) out[r.week] = r; });
    return out;
  }, [monthRows]);

  const record = byWeek[selectedWeek] || null;
  const stats  = useMemo(() => recordToStats(record), [record]);

  const year = useMemo(() => {
    if (record && record.year) return record.year;
    const now = new Date();
    const mi = MONTHS.indexOf(selectedMonth);
    return mi > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear();
  }, [record, selectedMonth]);

  const handleSaveImage = async () => {
    if (!record) return;
    setSaving(true);
    try {
      await saveElementAsImage(
        document.querySelector(".print-area"),
        `${safeName(selectedCSR)}_${selectedMonth}_${year}_${safeName(selectedWeek)}_Scorecard.png`,
      );
    } catch (e) {
      alert("Could not save image: " + (e?.message || e));
    } finally {
      setSaving(false);
    }
  };

  // ── Styles (same top bar as the Monthly dashboard) ──
  const iStyle = {
    background:"#fff", border:"1.5px solid #e2e8f0", borderRadius:8,
    color:"#1e293b", padding:"8px 12px", fontSize:13, outline:"none",
    fontFamily:"inherit", boxShadow:"0 1px 3px rgba(0,0,0,0.06)",
  };
  const btnStyle = {
    background:"#fff", color:"#1e3a8a", border:"1.5px solid #1e3a8a", borderRadius:8,
    padding:"6px 12px", fontSize:12, fontWeight:700, cursor:"pointer",
    fontFamily:"inherit", whiteSpace:"nowrap",
  };

  const teams = Array.isArray(record?.teams) ? record.teams.filter(Boolean) : [];
  const status = getStatus(stats?.finalScore ?? null);

  return (
    <div style={{ minHeight:"100vh", background:"#f6f7fb", fontFamily:"'Inter','DM Sans',system-ui,sans-serif", color:"#1e293b", padding:"0 0 64px" }}>

      {/* ── Top Bar ── */}
      <div className="no-print" style={{ background:"#fff", borderBottom:"1px solid #e2e8f0", padding:"14px 32px", display:"flex", gap:12, alignItems:"center", flexWrap:"wrap", position:"sticky", top:0, zIndex:50, boxShadow:"0 1px 6px rgba(0,0,0,0.06)" }}>
        <span style={{ fontSize:16, fontWeight:800, color:"#1e293b", marginRight:4 }}>📆 Weekly Performance Dashboard</span>

        <select value={selectedCSR} onChange={e => setSelectedCSR(e.target.value)} style={{ ...iStyle, minWidth:220 }}>
          <option value="">Select CSR…</option>
          {pickerNames.filter(n => !isInactive(n)).map(n => <option key={n} value={n}>{n}</option>)}
          {pickerNames.some(isInactive) && (
            <optgroup label="Inactive (history only)">
              {pickerNames.filter(isInactive).map(n => <option key={n} value={n}>{n}</option>)}
            </optgroup>
          )}
        </select>
        <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} style={{ ...iStyle, minWidth:140 }}>
          <option value="">Select month…</option>
          {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        <select value={selectedWeek} onChange={e => setSelectedWeek(e.target.value)} style={{ ...iStyle, minWidth:120 }}>
          <option value="">Select week…</option>
          {WEEKS.map(w => <option key={w} value={w}>{w}</option>)}
        </select>

        {record && !loading && (
          <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:10 }}>
            {isInactive(selectedCSR) && <span style={{ padding:"4px 12px", borderRadius:999, fontSize:11, fontWeight:700, background:"#EEF1F6", border:"1.5px solid #E2E8F3", color:"#6D7892" }}>Inactive CSR</span>}
            <span style={{ padding:"4px 12px", borderRadius:999, fontSize:11, fontWeight:700, background:status.bg, border:`1.5px solid ${status.border}`, color:status.color }}>
              {status.label}
            </span>
            <span style={{ fontSize:11, color:"#64748b" }}>
              {Object.keys(byWeek).length}/4 weeks entered · {selectedMonth}
            </span>
            <button style={btnStyle} onClick={handleSaveImage} disabled={saving}>{saving ? "⏳ Saving…" : "🖼️ Save as Image"}</button>
          </div>
        )}
      </div>

      {/* ── Empty / loading / error states ── */}
      {!selectedCSR && (
        <div style={{ textAlign:"center", paddingTop:80 }}>
          <div style={{ fontSize:48, marginBottom:16 }}>📆</div>
          <p style={{ color:"#64748b", fontSize:16, fontWeight:600 }}>Select a CSR, month, and week to view their scorecard.</p>
        </div>
      )}
      {loading && <div style={{ textAlign:"center", paddingTop:80 }}><p style={{ color:"#64748b" }}>⏳ Loading scorecard…</p></div>}
      {error && !loading && (
        <div style={{ textAlign:"center", paddingTop:80 }}>
          <div style={{ fontSize:40, marginBottom:12 }}>😕</div>
          <p style={{ color:"#ef4444", fontWeight:600 }}>{error}</p>
          <p style={{ color:"#94a3b8", fontSize:13, marginTop:8 }}>Try a different CSR, month, or week.</p>
        </div>
      )}

      {/* ── ONE-PAGE SCORECARD (same 3:2 card as Monthly) ── */}
      {record && stats && !loading && (
        <div style={{ padding:"22px 24px" }}>
          <ScaledCanvas>
            <Scorecard
              kind="weekly"
              csr={selectedCSR}
              period={`${selectedMonth} ${year} · ${selectedWeek}`}
              s={stats}
              byWeek={byWeek}
              currentWeek={selectedWeek}
              insight={autoInsight(stats.finalScore)}
              actionPlan={autoActionPlan(stats.finalScore)}
              footer={[teams.join(" + "), record.quarter].filter(Boolean).join(" · ") || "Weekly entry"}
            />
          </ScaledCanvas>
        </div>
      )}
    </div>
  );
}
