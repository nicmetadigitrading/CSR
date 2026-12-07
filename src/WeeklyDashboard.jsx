import { useState, useEffect, useMemo } from "react";
import { supabase } from "./supabaseClient";
import { Scorecard, ScaledCanvas, recordToStats, averageStats, saveElementAsImage, safeName, getStatus } from "./Scorecard";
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

// ── Week range ─────────────────────────────────────────────────────────────────
// Every month has exactly Week 1–4 in this system, so 4 consecutive weeks = 1 month
// (e.g. Nov W2 → Dec W1). Nov W2 → Dec W2 is 5 weeks.
const MAX_RANGE_WEEKS = 6;
const WEEKS_PER_YEAR = MONTHS.length * WEEKS.length;   // 48

function buildRange(fromMonth, fromWeek, toMonth, toWeek, startYear) {
  const fromIdx = MONTHS.indexOf(fromMonth) * 4 + WEEKS.indexOf(fromWeek);
  let toIdx = MONTHS.indexOf(toMonth) * 4 + WEEKS.indexOf(toWeek);
  if (fromIdx < 0 || toIdx < 0) return [];
  if (toIdx < fromIdx) toIdx += WEEKS_PER_YEAR;           // e.g. Dec W3 → Jan W2 crosses into next year
  const slots = [];
  for (let i = fromIdx; i <= toIdx; i++) {
    const year = startYear + Math.floor(i / WEEKS_PER_YEAR);
    const mi = Math.floor((i % WEEKS_PER_YEAR) / 4), wi = i % 4;
    slots.push({ key:`${year}-${mi}-${wi}`, year, month:MONTHS[mi], week:WEEKS[wi], label:`${MONTHS[mi].slice(0,3)} W${wi + 1}` });
  }
  return slots;
}

function rangeInsight(score) {
  if (score === null) return "Insufficient data for the selected weeks.";
  if (score >= 4.5) return "Outstanding across the selected weeks. Keep the standard and help mentor teammates.";
  if (score >= 4.0) return "Passing across the selected weeks. Stay consistent and lift the weakest KPI.";
  if (score >= 3.5) return "Near passing for this period. Focus on consistency to reach the 4.00 passing mark.";
  if (score >= 3.0) return "Below target for this period. A structured coaching plan is recommended.";
  return "Critical for this period. Immediate coaching and close TL follow-up are needed.";
}

function rangeActionPlan(score) {
  if (score === null) return "Enter the missing weeks to generate an action plan.";
  if (score >= 4.5) return "Continue current practices and mentor lower-performing teammates.";
  if (score >= 4.0) return "Pick the weakest KPI and set a weekly target for the next period.";
  if (score >= 3.5) return "Weekly 1-on-1 with the TL; review recordings for repeat issues.";
  return "Daily check-ins with the TL and a written improvement plan.";
}

// ── MAIN ───────────────────────────────────────────────────────────────────────
export default function WeeklyDashboard() {
  const [csrNames,      setCsrNames]      = useState(DEFAULT_CSR_NAMES);
  const [selectedCSR,   setSelectedCSR]   = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedWeek,  setSelectedWeek]  = useState("");
  const [monthRows, setMonthRows] = useState([]);   // every entry for this CSR + month
  const [prevMonthRows, setPrevMonthRows] = useState([]);   // previous month — only used for Week 1's "last week"
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(null);
  const [saving,    setSaving]    = useState(false);

  // ── Week range state ──
  const thisYear = new Date().getFullYear();
  const [mode, setMode]           = useState("single");   // "single" | "range"
  const [fromMonth, setFromMonth] = useState("");
  const [fromWeek,  setFromWeek]  = useState("Week 1");
  const [toMonth,   setToMonth]   = useState("");
  const [toWeek,    setToWeek]    = useState("Week 4");
  const [startYear, setStartYear] = useState(thisYear);
  const [rangeRows, setRangeRows] = useState([]);
  const [excluded,  setExcluded]  = useState(() => new Set());   // slot keys left out of the average
  const [excludeReason, setExcludeReason] = useState("");
  const isRange = mode === "range";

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
    if (isRange || !selectedCSR || !selectedMonth || !selectedWeek) return;
    let cancelled = false;
    (async () => {
      setLoading(true); setError(null); setMonthRows([]); setPrevMonthRows([]);
      const prevMonth = MONTHS[(MONTHS.indexOf(selectedMonth) + 11) % 12];
      const { data, error: err } = await supabase
        .from("performance_entries").select("*")
        .eq("csr_name", selectedCSR).in("month", [selectedMonth, prevMonth])
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (err) setError(err.message);
      else {
        const rows = data || [];
        setMonthRows(rows.filter(r => r.month === selectedMonth));
        setPrevMonthRows(prevMonth === selectedMonth ? [] : rows.filter(r => r.month === prevMonth));
        if (!rows.some(r => r.month === selectedMonth && r.week === selectedWeek)) setError("No record found for this selection.");
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [isRange, selectedCSR, selectedMonth, selectedWeek]);

  // Latest entry per week (rows arrive newest first).
  const byWeek = useMemo(() => {
    const out = {};
    monthRows.forEach(r => { if (!out[r.week]) out[r.week] = r; });
    return out;
  }, [monthRows]);

  const record = byWeek[selectedWeek] || null;
  const stats  = useMemo(() => recordToStats(record), [record]);

  // "Last week": the week before in this month, or Week 4 of the previous month (previous year for January).
  const { prevRecord, prevLabel } = useMemo(() => {
    const wi = WEEKS.indexOf(selectedWeek);
    if (wi > 0) return { prevRecord: byWeek[WEEKS[wi - 1]] || null, prevLabel: `Wk ${wi}` };
    if (wi !== 0) return { prevRecord: null, prevLabel: null };
    const pm = MONTHS[(MONTHS.indexOf(selectedMonth) + 11) % 12];
    const wantYear = record?.year ? Number(record.year) - (selectedMonth === "January" ? 1 : 0) : null;
    const r = prevMonthRows.find(x => x.week === "Week 4" && (wantYear === null || x.year == null || Number(x.year) === wantYear)) || null;
    return { prevRecord: r, prevLabel: `${pm.slice(0, 3)} Wk 4` };
  }, [selectedWeek, selectedMonth, byWeek, prevMonthRows, record]);

  const year = useMemo(() => {
    if (record && record.year) return record.year;
    const now = new Date();
    const mi = MONTHS.indexOf(selectedMonth);
    return mi > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear();
  }, [record, selectedMonth]);

  // ── Week range: slots, fetch, average ──
  const slots = useMemo(
    () => (fromMonth && toMonth ? buildRange(fromMonth, fromWeek, toMonth, toWeek, startYear) : []),
    [fromMonth, fromWeek, toMonth, toWeek, startYear]
  );
  const tooLong = slots.length > MAX_RANGE_WEEKS;
  const slotKey = slots.map(s => s.key).join("|");

  useEffect(() => {
    if (!isRange || !selectedCSR || !slots.length || tooLong) return;
    let cancelled = false;
    (async () => {
      setLoading(true); setError(null); setRangeRows([]);
      const months = [...new Set(slots.map(s => s.month))];
      const { data, error: err } = await supabase
        .from("performance_entries").select("*")
        .eq("csr_name", selectedCSR).in("month", months)
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (err) setError(err.message); else setRangeRows(data || []);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [isRange, selectedCSR, slotKey, tooLong]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new CSR or range starts with every week included.
  useEffect(() => { setExcluded(new Set()); setExcludeReason(""); }, [selectedCSR, slotKey]);

  // Latest entry for each slot. Rows saved without a year still match (older entries).
  const rangeSlots = useMemo(() => slots.map(s => ({
    ...s,
    rec: rangeRows.find(r => r.month === s.month && r.week === s.week && (r.year == null || Number(r.year) === s.year)) || null,
    excluded: excluded.has(s.key),
  })), [slots, rangeRows, excluded]);
  const usedSlots    = rangeSlots.filter(s => s.rec && !s.excluded);
  const withData     = rangeSlots.filter(s => s.rec);
  const rangeStats   = useMemo(() => averageStats(usedSlots.map(s => recordToStats(s.rec))), [usedSlots]);
  const excludedList = rangeSlots.filter(s => s.excluded);
  const toggleExclude = (key) => setExcluded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });

  const rangeTitle = !slots.length ? ""
    : slots[0].year === slots[slots.length - 1].year
      ? `${slots[0].label} – ${slots[slots.length - 1].label} ${slots[0].year}`
      : `${slots[0].label} ${slots[0].year} – ${slots[slots.length - 1].label} ${slots[slots.length - 1].year}`;
  const rangeNote = excludedList.length
    ? `Excluded from the average: ${excludedList.map(s => s.label).join(", ")}${excludeReason.trim() ? ` — ${excludeReason.trim()}` : " (no reason given)"}.`
    : null;
  const rangeTeams = [...new Set(usedSlots.flatMap(s => Array.isArray(s.rec.teams) ? s.rec.teams : []).filter(Boolean))];

  const handleSaveImage = async () => {
    if (isRange) {
      if (!rangeStats) return;
      setSaving(true);
      try {
        await saveElementAsImage(
          document.querySelector(".print-area"),
          `${safeName(selectedCSR)}_${safeName(slots[0].label + "-" + slots[slots.length - 1].label)}_${slots[0].year}_Range_Scorecard.png`,
        );
      } catch (e) { alert("Could not save image: " + (e?.message || e)); }
      finally { setSaving(false); }
      return;
    }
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

  const toggleBtn = (active) => ({
    padding:"6px 14px", fontSize:12, fontWeight:700, border:"none", cursor:"pointer",
    fontFamily:"inherit", background: active ? "#1e3a8a" : "transparent",
    color: active ? "#fff" : "#475569", borderRadius:6,
  });

  const teams = Array.isArray(record?.teams) ? record.teams.filter(Boolean) : [];
  const status = getStatus((isRange ? rangeStats?.finalScore : stats?.finalScore) ?? null);
  const yearOptions = [thisYear - 2, thisYear - 1, thisYear];

  return (
    <div style={{ minHeight:"100vh", background:"#f6f7fb", fontFamily:"'Inter','DM Sans',system-ui,sans-serif", color:"#1e293b", padding:"0 0 64px" }}>

      {/* ── Top Bar ── */}
      <div className="no-print" style={{ background:"#fff", borderBottom:"1px solid #e2e8f0", padding:"14px 32px", display:"flex", gap:12, alignItems:"center", flexWrap:"wrap", position:"sticky", top:0, zIndex:50, boxShadow:"0 1px 6px rgba(0,0,0,0.06)" }}>
        <span style={{ fontSize:16, fontWeight:800, color:"#1e293b", marginRight:4 }}>📆 Weekly Performance Dashboard</span>

        <div style={{ display:"inline-flex", padding:3, background:"#f1f5f9", borderRadius:8, border:"1px solid #e2e8f0" }}>
          <button style={toggleBtn(!isRange)} onClick={() => { setMode("single"); setError(null); }}>Single Week</button>
          <button style={toggleBtn(isRange)} onClick={() => { setMode("range"); setError(null); }}>Week Range</button>
        </div>

        <select value={selectedCSR} onChange={e => setSelectedCSR(e.target.value)} style={{ ...iStyle, minWidth:220 }}>
          <option value="">Select CSR…</option>
          {pickerNames.filter(n => !isInactive(n)).map(n => <option key={n} value={n}>{n}</option>)}
          {pickerNames.some(isInactive) && (
            <optgroup label="Inactive (history only)">
              {pickerNames.filter(isInactive).map(n => <option key={n} value={n}>{n}</option>)}
            </optgroup>
          )}
        </select>
        {isRange ? (
          <div style={{ display:"inline-flex", alignItems:"center", gap:6, flexWrap:"wrap" }}>
            <span style={{ fontSize:12, color:"#64748b", fontWeight:700 }}>From</span>
            <select value={fromMonth} onChange={e => setFromMonth(e.target.value)} style={{ ...iStyle, minWidth:120 }}>
              <option value="">Month…</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={fromWeek} onChange={e => setFromWeek(e.target.value)} style={iStyle}>
              {WEEKS.map(w => <option key={w} value={w}>{w}</option>)}
            </select>
            <span style={{ fontSize:12, color:"#64748b", fontWeight:700 }}>to</span>
            <select value={toMonth} onChange={e => setToMonth(e.target.value)} style={{ ...iStyle, minWidth:120 }}>
              <option value="">Month…</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={toWeek} onChange={e => setToWeek(e.target.value)} style={iStyle}>
              {WEEKS.map(w => <option key={w} value={w}>{w}</option>)}
            </select>
            <select value={startYear} onChange={e => setStartYear(Number(e.target.value))} style={iStyle} title="Year of the first week">
              {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            {slots.length > 0 && (
              <span style={{ fontSize:11, color: tooLong ? "#dc2626" : "#94a3b8", fontWeight: tooLong ? 700 : 500 }}>
                {slots.length} week{slots.length > 1 ? "s" : ""}{slots.length === 4 ? " = 1 month" : ""}{tooLong ? ` · max ${MAX_RANGE_WEEKS}` : ""}
                {slots[slots.length - 1].year !== slots[0].year ? " · crosses year-end" : ""}
              </span>
            )}
          </div>
        ) : (
          <>
            <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} style={{ ...iStyle, minWidth:140 }}>
              <option value="">Select month…</option>
              {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={selectedWeek} onChange={e => setSelectedWeek(e.target.value)} style={{ ...iStyle, minWidth:120 }}>
              <option value="">Select week…</option>
              {WEEKS.map(w => <option key={w} value={w}>{w}</option>)}
            </select>
          </>
        )}

        {isRange && rangeStats && !loading && (
          <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:10 }}>
            {isInactive(selectedCSR) && <span style={{ padding:"4px 12px", borderRadius:999, fontSize:11, fontWeight:700, background:"#EEF1F6", border:"1.5px solid #E2E8F3", color:"#6D7892" }}>Inactive CSR</span>}
            <span style={{ padding:"4px 12px", borderRadius:999, fontSize:11, fontWeight:700, background:status.bg, border:`1.5px solid ${status.border}`, color:status.color }}>
              {status.label}
            </span>
            <span style={{ fontSize:11, color:"#64748b" }}>Average of {usedSlots.length} of {slots.length} weeks</span>
            <button style={btnStyle} onClick={handleSaveImage} disabled={saving}>{saving ? "⏳ Saving…" : "🖼️ Save as Image"}</button>
          </div>
        )}

        {!isRange && record && !loading && (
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
          <p style={{ color:"#64748b", fontSize:16, fontWeight:600 }}>
            {isRange ? "Select a CSR and a From / To week to see the average for that range." : "Select a CSR, month, and week to view their scorecard."}
          </p>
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

      {/* ════════ WEEK RANGE ════════ */}
      {isRange && selectedCSR && !loading && !error && (
        tooLong ? (
          <div style={{ textAlign:"center", paddingTop:80 }}>
            <p style={{ color:"#ef4444", fontWeight:600 }}>That range is {slots.length} weeks. Pick up to {MAX_RANGE_WEEKS} weeks.</p>
            <p style={{ color:"#94a3b8", fontSize:13, marginTop:8 }}>Tip: 4 weeks = 1 month (e.g. Nov Week 2 → Dec Week 1).</p>
          </div>
        ) : !slots.length ? null : !withData.length ? (
          <div style={{ textAlign:"center", paddingTop:80 }}>
            <div style={{ fontSize:40, marginBottom:12 }}>😕</div>
            <p style={{ color:"#ef4444", fontWeight:600 }}>No weekly entries for {selectedCSR} from {rangeTitle}.</p>
          </div>
        ) : (
          <div style={{ padding:"22px 24px" }}>
            {/* Include / exclude weeks — not part of the saved image */}
            <div className="no-print" style={{ maxWidth:1536, margin:"0 auto 12px", background:"#fff", border:"1px solid #e2e8f0", borderRadius:12, padding:"12px 16px", display:"flex", flexDirection:"column", gap:10 }}>
              <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                <span style={{ fontSize:12, fontWeight:800, color:"#475569", marginRight:4 }}>Weeks in the average:</span>
                {rangeSlots.map(s => {
                  const has = !!s.rec, off = s.excluded;
                  return (
                    <button key={s.key} onClick={() => has && toggleExclude(s.key)} disabled={!has}
                      title={!has ? "No entry for this week" : off ? "Click to include again" : "Click to exclude from the average"}
                      style={{ padding:"5px 12px", borderRadius:999, fontSize:12, fontWeight:700, fontFamily:"inherit", cursor: has ? "pointer" : "default",
                        border:`1.5px solid ${!has ? "#e2e8f0" : off ? "#fca5a5" : "#86efac"}`,
                        background: !has ? "#f8fafc" : off ? "#fef2f2" : "#f0fdf4",
                        color: !has ? "#94a3b8" : off ? "#b91c1c" : "#166534",
                        textDecoration: off ? "line-through" : "none" }}>
                      {!has ? "○" : off ? "✕" : "✓"} {s.label}{has ? ` · ${parseFloat(s.rec.final_score).toFixed(2)}` : " · no entry"}
                    </button>
                  );
                })}
              </div>
              {excludedList.length > 0 && (
                <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
                  <span style={{ fontSize:12, color:"#b91c1c", fontWeight:700 }}>Reason for excluding {excludedList.map(s => s.label).join(", ")}:</span>
                  <input value={excludeReason} onChange={e => setExcludeReason(e.target.value.slice(0, 80))} maxLength={80}
                    placeholder="e.g. on approved leave, system outage" style={{ ...iStyle, flex:1, minWidth:260, padding:"6px 10px", fontSize:12 }} />
                  <span style={{ fontSize:11, color:"#94a3b8" }}>Shown on the scorecard.</span>
                </div>
              )}
            </div>

            {rangeStats ? (
              <ScaledCanvas>
                <Scorecard
                  kind="range"
                  csr={selectedCSR}
                  team={rangeTeams.join(" + ")}
                  period={`${rangeTitle} · ${slots.length} weeks`}
                  s={rangeStats}
                  weekSlots={rangeSlots}
                  insight={rangeInsight(rangeStats.finalScore)}
                  actionPlan={rangeActionPlan(rangeStats.finalScore)}
                  note={rangeNote}
                  footer={`Average of ${usedSlots.length} of ${slots.length} weeks`}
                />
              </ScaledCanvas>
            ) : (
              <div style={{ textAlign:"center", paddingTop:60 }}>
                <p style={{ color:"#ef4444", fontWeight:600 }}>Every week with data is excluded, so there's nothing to average.</p>
              </div>
            )}
          </div>
        )
      )}

      {/* ── ONE-PAGE SCORECARD (same 3:2 card as Monthly) ── */}
      {!isRange && record && stats && !loading && (
        <div style={{ padding:"22px 24px" }}>
          <ScaledCanvas>
            <Scorecard
              kind="weekly"
              csr={selectedCSR}
              team={teams.join(" + ")}
              prevRecord={prevRecord}
              prevLabel={prevLabel}
              period={`${selectedMonth} ${year} · ${selectedWeek}`}
              s={stats}
              byWeek={byWeek}
              currentWeek={selectedWeek}
              insight={autoInsight(stats.finalScore)}
              actionPlan={autoActionPlan(stats.finalScore)}
              footer={record.quarter ? `${record.quarter} ${year}` : "Weekly entry"}
            />
          </ScaledCanvas>
        </div>
      )}
    </div>
  );
}
