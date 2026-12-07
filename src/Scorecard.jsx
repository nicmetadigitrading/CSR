// Shared one-page scorecard used by both MonthlyDashboard and WeeklyDashboard.
// Scoring helpers, pass rules, colour targets and image export all live here,
// so the two dashboards always look and score the same way.
import { useState, useLayoutEffect, useRef } from "react";

// ─── HELPERS ──────────────────────────────────────────────────────────────────
// Converts a 0–5 score to a percentage using the company grade scale
// (the same one shown in the entry forms' grade dropdowns):
//   5 = 100%   4 = 90%   3 = 80%   2 = 70%   1 = 60%   0 = 0%
// Between 1 and 5 each point is 10 percentage points, so 4.0/5 is exactly 90%.
// Between 0 and 1 it rises evenly from 0% to 60%.
export function scoreToPct(val) {
  const v = parseFloat(val);
  if (isNaN(v)) return null;
  const s = Math.max(0, Math.min(5, v));
  return s <= 1 ? s * 60 : 50 + s * 10;
}
export const scalePct = scoreToPct;   // KRA / behavioral / category scores
export const gradePct = scoreToPct;   // individual 0–5 grades
export function kpiPct(val) { const v = parseFloat(val); return isNaN(v) ? null : v * 100; }
export function fmt(val, d=2) { return val !== null && val !== undefined ? parseFloat(val).toFixed(d) : "—"; }
export function fmtPct(val, d=2) { return val !== null && val !== undefined ? parseFloat(val).toFixed(d) + "%" : "—"; }
export const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
export const ratePct = (v) => !isNum(v) ? null : (v > 1 ? v : v * 100); // handles 0.62 or 62
const num = (v) => { const n = parseFloat(v); return isNaN(n) ? null : n; };

// Philippine peso, e.g. ₱1,234,567.89
const PHP_FMT = new Intl.NumberFormat("en-PH", { style:"currency", currency:"PHP", minimumFractionDigits:2, maximumFractionDigits:2 });
export const fmtPeso = (v) => isNum(v) ? PHP_FMT.format(v) : "—";

// ── Overall % ──
// Same weights the entry forms use for the final score: KRA 70% + Behavioral 30%.
// The overall % is simply the final score on the grade scale above, so a score
// of 4.00/5 or more is always 90% or more (and the other way round).
export const PASSING_PCT   = 90;   // 4.0/5 — passed (green)
export const NEAR_PASS_PCT = 85;   // 3.5/5 — 85% to 89.99% is a near miss (orange); under 85% is red
export const KRA_WEIGHT    = 0.7;
export const BI_WEIGHT     = 0.3;
const round2 = (v) => Math.round(v * 100) / 100;
// The score exactly as the card displays it (toFixed(2)), so "4.00 / 5" is never shown next to 89.9x%.
const shownScore = (v) => Number(Number(v).toFixed(2));
export function overallPct(s) {
  if (!s) return null;
  if (isNum(s.finalScore)) return round2(scoreToPct(shownScore(s.finalScore)));
  const k = scalePct(s.kraTotal), b = scalePct(s.biScore);
  if (k === null && b === null) return null;
  if (k === null) return round2(b);
  if (b === null) return round2(k);
  return round2(k * KRA_WEIGHT + b * BI_WEIGHT);
}
export const isPassing = (pct) => isNum(pct) && round2(pct) >= PASSING_PCT;
// "pass" (≥ 90%, green) · "near" (85–89.99%, orange) · "fail" (< 85%, red) · "none"
export function overallBand(pct) {
  if (!isNum(pct)) return "none";
  const p = round2(pct);
  return p >= PASSING_PCT ? "pass" : p >= NEAR_PASS_PCT ? "near" : "fail";
}
export const scorePasses = (score) => isNum(parseFloat(score)) && isPassing(scoreToPct(shownScore(score)));

export function getStatus(score) {
  if (score === null || score === undefined) return { label:"No Data", color:"#94a3b8", bg:"#f1f5f9", border:"#e2e8f0" };
  if (score >= 4.5) return { label:"Outstanding",      color:"#16a34a", bg:"#f0fdf4", border:"#bbf7d0" };
  if (score >= 4.0) return { label:"Good Performance", color:"#65a30d", bg:"#f7fee7", border:"#d9f99d" };
  if (score >= 3.5) return { label:"Needs Monitoring", color:"#d97706", bg:"#fffbeb", border:"#fde68a" };
  if (score >= 3.0) return { label:"For Coaching",     color:"#ea580c", bg:"#fff7ed", border:"#fed7aa" };
  return               { label:"Critical",             color:"#dc2626", bg:"#fef2f2", border:"#fecaca" };
}

// One performance_entries row → the stats shape the card reads.
export function recordToStats(r) {
  if (!r) return null;
  return {
    weeksPresent: 1,
    finalScore: num(r.final_score),
    kraTotal:   num(r.kra_total),
    biScore:    num(r.bi_score),
    kraBP:      num(r.kra_bp),
    kraCust:    num(r.kra_customer),
    kraPlp:     num(r.kra_people),
    kraFin:     num(r.kra_financial),
    bi1: num(r.bi1), bi2: num(r.bi2), bi3: num(r.bi3), bi4: num(r.bi4), bi5: num(r.bi5),
    rmoScore:  kpiPct(num(r.rmo_kpi_score)),
    rtsScore:  kpiPct(num(r.rts_kpi_score)),
    convScore: kpiPct(num(r.conversion_kpi_score)),
    dsrScore:  kpiPct(num(r.delivery_success_kpi_score)),
    upsScore:  kpiPct(num(r.upsell_kpi_score)),
    escKpi:    num(r.esc_kpi_score),
    verifiedPct: gradePct(num(r.g_4_1_4)),   // Verified Calls (weekly form)
    salesEncPct: gradePct(num(r.g_6_1_1)),   // Sales Encoding Accuracy (weekly form)
    delivered: num(r.delivered),
    returned:  num(r.returned),
    escPoints: num(r.esc_points),
    convRoas:  num(r.conversion_roas),
    rtsRaw:    num(r.rts_pct),
    dsrRaw:    num(r.delivery_success_rate),
    rmoRaw:    num(r.weekly_rmo_rate),
    upsRaw:    num(r.upsell_rate),
  };
}

// Average of several weeks (each from recordToStats). Weeks missing a value are skipped for that value.
export function averageStats(list) {
  const rows = (list || []).filter(Boolean);
  if (!rows.length) return null;
  const out = { weeksPresent: rows.length };
  const keys = new Set(rows.flatMap(r => Object.keys(r)));
  keys.forEach(k => {
    if (k === "weeksPresent") return;
    const v = rows.map(r => r[k]).filter(isNum);
    out[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
  return out;
}

// ─── SAVE AS IMAGE ────────────────────────────────────────────────────────────
// Loads html-to-image once from a CDN (no npm install needed).
let _htmlToImage = null;
function loadHtmlToImage() {
  if (window.htmlToImage) return Promise.resolve(window.htmlToImage);
  if (_htmlToImage) return _htmlToImage;
  _htmlToImage = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/dist/html-to-image.js";
    s.async = true;
    s.onload = () => window.htmlToImage ? resolve(window.htmlToImage) : reject(new Error("html-to-image failed to load"));
    s.onerror = () => { _htmlToImage = null; reject(new Error("Could not load the image library. Check your internet connection.")); };
    document.head.appendChild(s);
  });
  return _htmlToImage;
}

// Saves ONLY the scorecard element as one PNG (no app nav, no buttons).
// The one-page card is a fixed 1536 × 1024 canvas, so its PNG is always 3:2
// (3072 × 2048 at pixelRatio 2), whatever the screen size.
export async function saveElementAsImage(el, filename) {
  if (!el) return;
  const lib = await loadHtmlToImage();

  // Let wide tables expand so nothing is cut off by horizontal scroll.
  const scrollers = Array.from(el.querySelectorAll("*")).filter(n => n.style && n.style.overflowX === "auto");
  scrollers.forEach(n => { n.dataset.prevOverflow = n.style.overflowX; n.style.overflowX = "visible"; });

  const width  = Math.max(el.scrollWidth, el.offsetWidth);
  const height = el.scrollHeight;
  const opts = {
    backgroundColor: "#f8fafc",
    pixelRatio: 2,
    width, height,
    style: { margin:"0", maxWidth:"none", width: width + "px", transform:"none" },
    filter: (node) => !(node.classList && node.classList.contains("no-print")),
    cacheBust: true,
  };

  try {
    let dataUrl;
    try {
      dataUrl = await lib.toPng(el, opts);
    } catch (e) {
      // Retry without embedding web fonts (some browsers block cross-origin font CSS)
      dataUrl = await lib.toPng(el, { ...opts, skipFonts: true });
    }
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  } finally {
    scrollers.forEach(n => { n.style.overflowX = n.dataset.prevOverflow; delete n.dataset.prevOverflow; });
  }
}

export const safeName = (s) => String(s).replace(/[^\w-]+/g, "_");

// ─── ONE-PAGE SCORECARD ───────────────────────────────────────────────────────
// Drawn on a fixed 1536 × 1024 (3:2) canvas and scaled to fit the screen, so the
// on-screen card, the saved PNG and every CSR's card all keep the same proportions.
export const CANVAS_W = 1536;
export const CANVAS_H = 1024;
const WEEKS = ["Week 1","Week 2","Week 3","Week 4"];

// Basis panel colours: value turns red when it misses its target, green otherwise.
export const BASIS_TARGETS = {
  rtsMaxPct: 18,   // RTS %: 18% or below green (passing), above 18% red
  dsrMinPct: 82,   // Delivery Success: 82% or more green, under 82% red
  rmoMinPct: 85,   // RMO Rate: 85% or more green, under 85% red
  escMin:    21,   // ESC Points: 21 or more green, under 21 red
  roasMin:   6.0,  // Conversion (ROAS): 6.0 or more green, under 6.0 red
  upsMinPct: 30,   // Upsell Rate: 30% or more green, under 30% red
};

const ellipsis = { whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" };

// Scales a fixed-size child to the available width, keeping its aspect ratio.
export function ScaledCanvas({ children }) {
  const outerRef = useRef(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const update = () => setScale(Math.min(1, el.clientWidth / CANVAS_W));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={outerRef} style={{ width:"100%", maxWidth:CANVAS_W, margin:"0 auto" }}>
      <div style={{ position:"relative", height:CANVAS_H * scale, overflow:"hidden", borderRadius:14 * scale, boxShadow:"0 2px 14px rgba(15,31,75,0.10)" }}>
        <div style={{ position:"absolute", top:0, left:0, width:CANVAS_W, height:CANVAS_H, transform:`scale(${scale})`, transformOrigin:"top left" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// ─── REPORT CARD ──────────────────────────────────────────────────────────────
// School-style report card: scores out of 5, a descriptor per row, PASSED / BELOW
// PASSING, the grading scale on the card. Percentages appear only in the Basis panel.
const RC = {
  navy:"#0f1f4b", ink:"#1e293b", muted:"#475569", faint:"#64748b", line:"#cfd6e2", soft:"#edf0f5",
  paper:"#fffdf8", page:"#e9ecf2", head:"#eef1f6", headStrong:"#dfe4ee", avgRow:"#f4f6fa", nowCol:"#f2f5fb",
  green:"#0f8a5f", greenDark:"#0b6b4a", greenBg:"#e4f5ef", greenBg2:"#d6f1e6", greenPanel:"#f1faf6",
  orange:"#b45309", orangeDark:"#92400e", orangeBg:"#fdebd3", orangePanel:"#fff7ed",
  red:"#b91c1c", redDark:"#991b1b", redBg:"#fde2dc", redBg2:"#fbd0c8", redPanel:"#fef4f2",
  serif:"'Source Serif 4', Georgia, 'Times New Roman', serif",
};
const shown2 = (v) => Number(Number(v).toFixed(2));
// Score bands — the same lines as before: 4.00 (= 90%) passes, 3.50 (= 85%) is near.
const scoreColor = (v) => !isNum(v) ? RC.faint : shown2(v) >= 4 ? RC.green : shown2(v) >= 3.5 ? RC.orange : RC.red;
export const PASSING_SCORE = 4.0;
export const GRADING_SCALE = [
  { min:4.5, range:"4.50 – 5.00", label:"Outstanding",      bg:RC.greenBg2,  fg:RC.greenDark,  pass:true  },
  { min:4.0, range:"4.00 – 4.49", label:"Good",             bg:RC.greenBg,   fg:RC.greenDark,  pass:true  },
  { min:3.5, range:"3.50 – 3.99", label:"Needs Monitoring", bg:RC.orangeBg,  fg:RC.orangeDark, pass:false },
  { min:3.0, range:"3.00 – 3.49", label:"For Coaching",     bg:RC.redBg,     fg:RC.redDark,    pass:false },
  { min:-1,  range:"below 3.00",  label:"Critical",         bg:RC.redBg2,    fg:"#7f1d1d",     pass:false },
];
export const descriptorFor = (v) => (!isNum(v) ? null : GRADING_SCALE.find(g => shown2(v) >= g.min));

const KRA_ROWS = [
  { label:"Business Process",   rk:"kra_bp",        sk:"kraBP"   },
  { label:"Customer",           rk:"kra_customer",  sk:"kraCust" },
  { label:"People Development", rk:"kra_people",    sk:"kraPlp"  },
  { label:"Financial",          rk:"kra_financial", sk:"kraFin"  },
  { label:"KRA Average",        rk:"kra_total",     sk:"kraTotal", avg:true },
];
const BI_ROWS = [
  { label:"Attendance & Reliability",        rk:"bi1", sk:"bi1" },
  { label:"Accountability & Compliance",     rk:"bi2", sk:"bi2" },
  { label:"Initiative & Adaptability",       rk:"bi3", sk:"bi3" },
  { label:"Professionalism & Collaboration", rk:"bi4", sk:"bi4" },
  { label:"Extreme Self-Care",               rk:"bi5", sk:"bi5" },
  { label:"Behavior Average",                rk:"bi_score", sk:"biScore", avg:true },
];
const recVal = (rec, key) => { if (!rec) return null; const n = parseFloat(rec[key]); return isNaN(n) ? null : n; };
// Whole grades (5, 4) stay whole; averages and KRA scores show 2 decimals.
const fmtScore = (v, allowWhole) => (!isNum(v) ? "—" : allowWhole && Number.isInteger(v) ? String(v) : Number(v).toFixed(2));

function Chip({ d, big }) {
  if (!d) return <span style={{ color:RC.faint, fontWeight:600 }}>—</span>;
  return <span style={{ display:"inline-block", padding: big ? "4px 14px" : "2px 10px", borderRadius:999, fontSize: big ? 16 : 13, fontWeight:800, whiteSpace:"nowrap", background:d.bg, color:d.fg }}>{d.label}</span>;
}

const th = { fontSize:13, fontWeight:800, letterSpacing:".06em", textTransform:"uppercase", color:RC.muted, background:RC.head, padding:"8px 8px", border:`1px solid ${RC.line}`, textAlign:"center", lineHeight:1.2 };
const td = { padding:"6px 8px", border:`1px solid ${RC.line}`, textAlign:"center", fontWeight:700, height:21, fontSize:17 };
const h2 = { margin:"0 0 6px", fontSize:16, fontWeight:900, letterSpacing:".1em", color:RC.navy };

// One table (KRA or Behavioral). cols: [{ key, label, rec, excluded, now }], final: { label, get(row) }, change: bool
function RcTable({ title, rows, cols, final, change, firstLabel }) {
  return (
    <section>
      <h2 style={h2}>{title} <span style={{ fontWeight:600, letterSpacing:0, color:RC.muted }}>· scores out of 5</span></h2>
      <table style={{ width:"100%", borderCollapse:"collapse", tableLayout:"fixed" }}>
        <colgroup>
          <col style={{ width:"31%" }} />
          {cols.map(c => <col key={c.key} />)}
          {final && <col />}
          {change && <col />}
          <col style={{ width:"19%" }} />
        </colgroup>
        <thead>
          <tr>
            <th style={{ ...th, textAlign:"left" }}>{firstLabel}</th>
            {cols.map(c => (
              <th key={c.key} style={{ ...th, ...(c.now ? { background:RC.headStrong, color:RC.navy } : null), ...(c.excluded ? { color:"#94a3b8", textDecoration:"line-through" } : null) }}>{c.label}</th>
            ))}
            {final && <th style={{ ...th, background:RC.headStrong, color:RC.navy }}>{final.label}</th>}
            {change && <th style={th}>Change</th>}
            <th style={th}>Descriptor</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(r => {
            const bg = r.avg ? { background:RC.avgRow, fontWeight:900 } : null;
            const main = final ? final.get(r) : cols.length ? r.vals[cols.length - 1] : null;
            const prev = change && cols.length > 1 ? r.vals[0] : null;
            const diff = change && isNum(main) && isNum(prev) ? shown2(main) - shown2(prev) : null;
            return (
              <tr key={r.label}>
                <td style={{ ...td, ...bg, textAlign:"left", fontWeight: r.avg ? 900 : 600, color:RC.navy, fontSize:16 }}>{r.label}</td>
                {cols.map((c, i) => {
                  const v = r.vals[i];
                  return (
                    <td key={c.key} style={{ ...td, ...bg,
                      color: c.excluded ? "#94a3b8" : scoreColor(v),
                      textDecoration: c.excluded && isNum(v) ? "line-through" : "none",
                      ...(c.now ? { background: r.avg ? "#e8edf6" : RC.nowCol, fontSize:19, fontWeight:900 } : null) }}>
                      {fmtScore(v, !r.avg)}
                    </td>
                  );
                })}
                {final && <td style={{ ...td, ...bg, color:scoreColor(main), fontSize:19, fontWeight:900 }}>{fmtScore(main, false)}</td>}
                {change && (
                  <td style={{ ...td, ...bg, color: diff === null ? RC.faint : Math.abs(diff) < 0.005 ? RC.muted : diff > 0 ? RC.green : RC.red, fontWeight: diff !== null && Math.abs(diff) >= 0.005 ? 800 : 600 }}>
                    {diff === null ? "—" : Math.abs(diff) < 0.005 ? "— same" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff).toFixed(2)}`}
                  </td>
                )}
                <td style={{ ...td, ...bg }}><Chip d={descriptorFor(main)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

const fieldBox = { borderBottom:"1px solid #94a3b8", paddingBottom:2, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" };
function Field({ label, value }) {
  return <div style={fieldBox}><span style={{ color:RC.muted, fontWeight:600 }}>{label}: </span><b style={{ color:RC.navy }}>{value || "—"}</b></div>;
}

/**
 * kind:            "monthly" | "weekly" | "range"
 * csr, period, team: header fields
 * s:               stats for the period (computeMonthStats / recordToStats / averageStats shape)
 * isMonthlySource: monthly only — one full-month entry, so no weekly columns
 * byWeek:          { "Week 1": row, ... } — monthly columns, and the weekly strip
 * currentWeek:     weekly only — "Week 2"
 * prevRecord, prevLabel: weekly only — last week's row (may be from the previous month) and its label
 * weekSlots:       range only — [{ key, label, rec, excluded }]
 * insight, actionPlan, note, footer: remarks box text
 */
export function Scorecard({ kind = "monthly", csr, period, team, s, isMonthlySource = false, byWeek = null, currentWeek = null,
  prevRecord = null, prevLabel = null, weekSlots = null, insight, actionPlan, note, footer }) {
  const weekly = kind === "weekly", range = kind === "range";
  const final = s?.finalScore;
  const fd = descriptorFor(final);
  const pass = isNum(final) && shown2(final) >= PASSING_SCORE;
  const tone = !isNum(final) ? { c:RC.faint, bg:"#f4f6fa", bd:RC.line }
    : pass ? { c:RC.green, bg:RC.greenPanel, bd:RC.green }
    : shown2(final) >= 3.5 ? { c:RC.orange, bg:RC.orangePanel, bd:RC.orange }
    : { c:RC.red, bg:RC.redPanel, bd:RC.red };

  // ── Columns ──
  const wkNum = (w) => String(w || "").replace("Week ", "");
  let cols, finalCol = null, change = false;
  if (weekly) {
    cols = [
      { key:"prev", label: prevLabel ? `Last week · ${prevLabel}` : "Last week", rec: prevRecord },
      { key:"now",  label:`This week · Wk ${wkNum(currentWeek)}`, rec:null, now:true, useStats:true },
    ];
    change = true;
  } else if (range) {
    cols = (weekSlots || []).map(sl => ({ key:sl.key, label:sl.label, rec:sl.rec, excluded:sl.excluded }));
    finalCol = { label:"Average", get:(r) => s?.[r.sk] ?? null };
  } else {
    cols = WEEKS.map(w => ({ key:w, label:`Wk ${wkNum(w)}`, rec: isMonthlySource ? null : (byWeek ? byWeek[w] : null) }));
    finalCol = { label:"Final", get:(r) => s?.[r.sk] ?? null };
  }
  const withVals = (defs) => defs.map(r => ({ ...r, vals: cols.map(c => (c.useStats ? (s?.[r.sk] ?? null) : recVal(c.rec, r.rk))) }));
  const kraRows = withVals(KRA_ROWS), biRows = withVals(BI_ROWS);

  // ── Strengths / focus from this period's scores (not the averages) ──
  const periodVal = (r) => (finalCol ? finalCol.get(r) : r.vals[r.vals.length - 1]);
  const scored = [...kraRows, ...biRows].filter(r => !r.avg).map(r => ({ label:r.label, v:periodVal(r) })).filter(r => isNum(r.v));
  const top = [...scored].sort((a, b) => b.v - a.v).slice(0, 2);
  const low = [...scored].sort((a, b) => a.v - b.v).filter(r => !top.includes(r)).slice(0, 2);
  const nextNoun = weekly ? "week" : range ? "period" : "month";
  const listText = (xs, withDesc) => xs.map(x => `${x.label} (${fmtScore(x.v, true)}${withDesc && shown2(x.v) < 4 ? ` · ${descriptorFor(x.v).label}` : ""})`).join(" and ");

  // ── Weekly strip in the rating box ──
  let strip = null;
  if (range) strip = (weekSlots || []).map(sl => ({ key:sl.key, label:sl.label.toUpperCase(), v:recVal(sl.rec, "final_score"), excluded:sl.excluded }));
  else if (!isMonthlySource) strip = WEEKS.map(w => ({ key:w, label: weekly && w === currentWeek ? `WK ${wkNum(w)} · NOW` : `WK ${wkNum(w)}`, v:recVal(byWeek && byWeek[w], "final_score"), now: weekly && w === currentWeek }));
  const prevFinal = weekly ? recVal(prevRecord, "final_score") : null;
  const weekDiff = isNum(final) && isNum(prevFinal) ? shown2(final) - shown2(prevFinal) : null;

  // ── Basis (the only place with percentages) ──
  const B = BASIS_TARGETS;
  const rtsP = isNum(s?.rtsRaw) ? s.rtsRaw * 100 : null, dsrP = isNum(s?.dsrRaw) ? s.dsrRaw * 100 : null;
  const rmoP = ratePct(s?.rmoRaw), upsP = ratePct(s?.upsRaw);
  const basisWord = weekly ? "" : range ? "Avg " : isMonthlySource ? "Total " : "Avg ";
  const basis = [
    { label:"RTS %",             val: fmtPct(rtsP), target:`≤ ${B.rtsMaxPct}%`, warn: isNum(rtsP) && rtsP > B.rtsMaxPct },
    { label:"Delivery Success",  val: fmtPct(dsrP), target:`≥ ${B.dsrMinPct}%`, warn: isNum(dsrP) && dsrP < B.dsrMinPct },
    { label:"RMO Rate",          val: fmtPct(rmoP), target:`≥ ${B.rmoMinPct}%`, warn: isNum(rmoP) && rmoP < B.rmoMinPct },
    { label:"ESC Points",        val: isNum(s?.escPoints) ? s.escPoints.toFixed(1) : "—", target:`≥ ${B.escMin}`, warn: isNum(s?.escPoints) && s.escPoints < B.escMin },
    { label:"Conversion (ROAS)", val: isNum(s?.convRoas) ? s.convRoas.toFixed(2) : "—", target:`≥ ${B.roasMin.toFixed(1)}`, warn: isNum(s?.convRoas) && s.convRoas < B.roasMin },
    { label:"Upsell Rate",       val: fmtPct(upsP), target:`≥ ${B.upsMinPct}%`, warn: isNum(upsP) && upsP < B.upsMinPct },
    { label:`${basisWord}Delivered`, val: fmtPeso(s?.delivered), target:"—", money:true },
    { label:`${basisWord}Returned`,  val: fmtPeso(s?.returned),  target:"—", money:true },
  ];
  const basisTitle = weekly ? "WEEKLY BASIS" : range ? "RANGE AVG BASIS" : `MONTHLY ${isMonthlySource ? "TOTAL" : "AVG"} BASIS`;
  const cellB = { padding:"5px 0", borderTop:`1px solid ${RC.soft}` };

  const title = weekly ? "Weekly Report Card" : range ? "Week Range Report Card" : "Monthly Report Card";
  const weeksEntered = byWeek ? Object.keys(byWeek).length : 0;
  const dataLine = weekly ? `Weekly entry · ${weeksEntered} of 4 weeks so far`
    : range ? `Average of ${(weekSlots || []).filter(x => x.rec && !x.excluded).length} of ${(weekSlots || []).length} weeks`
    : isMonthlySource ? "Monthly entry · full month" : `Weekly entries · ${s?.weeksPresent ?? 0} of 4 weeks`;
  const ratingTitle = weekly ? "THIS WEEK'S RATING" : range ? "RANGE RATING" : "FINAL RATING";

  return (
    <div className="print-area" style={{ width:CANVAS_W, height:CANVAS_H, boxSizing:"border-box", padding:22, background:RC.page, fontFamily:"'Inter','DM Sans',system-ui,sans-serif", color:RC.ink, overflow:"hidden" }}>
      <div style={{ height:"100%", boxSizing:"border-box", background:RC.paper, border:`3px double ${RC.navy}`, borderRadius:6, padding:"22px 28px", display:"flex", flexDirection:"column", gap:14 }}>

        {/* ── HEADER ── */}
        <header style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-end", gap:24, borderBottom:`2px solid ${RC.navy}`, paddingBottom:12 }}>
          <div style={{ minWidth:0 }}>
            <div style={{ fontSize:14, fontWeight:800, letterSpacing:".16em", color:RC.muted }}>META DIGITRADING · CSR PERFORMANCE</div>
            <h1 style={{ margin:"2px 0 0", fontFamily:RC.serif, fontSize:44, fontWeight:800, color:RC.navy, lineHeight:1.05, whiteSpace:"nowrap" }}>{title}</h1>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"minmax(0, 0.9fr) minmax(0, 1.1fr)", columnGap:28, rowGap:6, width:800, fontSize:16 }}>
            <Field label="Name" value={csr} />
            <Field label="Period" value={period} />
            <Field label="Team" value={team} />
            <Field label="Data" value={dataLine} />
          </div>
        </header>

        <div style={{ flex:1, minHeight:0, display:"grid", gridTemplateColumns:"minmax(0, 1fr) 440px", gap:22 }}>
          {/* ── LEFT: the two tables + remarks ── */}
          <div style={{ display:"flex", flexDirection:"column", gap:14, minWidth:0, minHeight:0 }}>
            <RcTable title="KEY RESULT AREAS" firstLabel="Area" rows={kraRows} cols={cols} final={finalCol} change={change} />
            <RcTable title="BEHAVIORAL INDICATORS" firstLabel="Indicator" rows={biRows} cols={cols} final={finalCol} change={change} />

            <section style={{ flex:1, minHeight:0, overflow:"hidden", border:`1px solid ${RC.line}`, borderRadius:8, padding:"12px 16px", display:"flex", flexDirection:"column", gap:5, background:"#fff" }}>
              <h2 style={{ ...h2, margin:0 }}>TEAM LEADER'S REMARKS</h2>
              {insight && <p style={{ margin:0, fontSize:15, lineHeight:1.4, color:RC.muted }}>{insight}</p>}
              {top.length > 0 && <p style={{ margin:0, fontSize:15, lineHeight:1.4 }}><b style={{ color:RC.greenDark }}>Strengths:</b> {listText(top, false)}.</p>}
              {low.length > 0 && (
                <p style={{ margin:0, fontSize:15, lineHeight:1.4 }}>
                  <b style={{ color:RC.orangeDark }}>Focus next {nextNoun}:</b> {listText(low, true)}.{actionPlan ? ` ${actionPlan}` : ""}
                </p>
              )}
              {note && <p style={{ margin:0, fontSize:14, lineHeight:1.35, color:RC.red }}>⚠ {note}</p>}
              <div style={{ marginTop:"auto", display:"grid", gridTemplateColumns:"repeat(2, minmax(0, 1fr))", gap:32, fontSize:13, color:RC.muted, paddingTop:8 }}>
                <div style={{ borderTop:`1px solid ${RC.ink}`, paddingTop:4 }}>Team Leader · signature &amp; date</div>
                <div style={{ borderTop:`1px solid ${RC.ink}`, paddingTop:4 }}>CSR · signature &amp; date</div>
              </div>
              <div style={{ fontSize:11, color:RC.faint, ...ellipsis }}>{footer ? `${footer} · ` : ""}Generated {new Date().toLocaleDateString()}</div>
            </section>
          </div>

          {/* ── RIGHT: rating, basis, grading scale ── */}
          <aside style={{ display:"flex", flexDirection:"column", gap:14, minWidth:0, minHeight:0 }}>
            <section style={{ border:`2px solid ${tone.bd}`, borderRadius:10, background:tone.bg, padding:"14px 18px", display:"flex", flexDirection:"column", gap:8 }}>
              <div style={{ fontSize:14, fontWeight:900, letterSpacing:".12em", color:RC.navy }}>{ratingTitle}</div>
              <div style={{ display:"flex", alignItems:"baseline", gap:12 }}>
                <span style={{ fontSize:64, fontWeight:900, color:tone.c, lineHeight:1 }}>{isNum(final) ? shown2(final).toFixed(2) : "—"}</span>
                <span style={{ fontSize:22, fontWeight:700, color:RC.muted }}>/ 5</span>
                <span style={{ marginLeft:"auto", display:"flex", flexDirection:"column", alignItems:"flex-end", gap:4 }}>
                  {isNum(final) && <span style={{ display:"inline-block", padding:"4px 14px", borderRadius:999, fontSize:16, fontWeight:800, background:tone.c, color:"#fff", whiteSpace:"nowrap" }}>{pass ? "PASSED" : "BELOW PASSING"}</span>}
                  {fd && <span style={{ fontSize:15, fontWeight:800, color:fd.fg }}>{fd.label}</span>}
                </span>
              </div>
              {isNum(final) && (
                <div style={{ fontSize:15, fontWeight:700, color: weekDiff !== null && weekDiff < 0 ? RC.red : pass ? RC.greenDark : tone.c }}>
                  {weekDiff !== null && `${Math.abs(weekDiff) < 0.005 ? "Same as" : `${weekDiff > 0 ? "▲" : "▼"} ${Math.abs(weekDiff).toFixed(2)} from`} last week (${shown2(prevFinal).toFixed(2)}) · `}
                  {pass ? `${(shown2(final) - PASSING_SCORE).toFixed(2)} above passing` : `${(PASSING_SCORE - shown2(final)).toFixed(2)} short of passing`}
                </div>
              )}
              {strip ? (
                <div style={{ display:"grid", gridTemplateColumns:`repeat(${strip.length}, minmax(0, 1fr))`, gap:6, fontSize:12, textAlign:"center" }}>
                  {strip.map(x => (
                    <div key={x.key} style={{ background: x.excluded || !isNum(x.v) ? "#f4f6fa" : "#fff", border: x.now ? `2px solid ${RC.navy}` : x.excluded || !isNum(x.v) ? `1px dashed ${RC.line}` : `1px solid ${RC.line}`, borderRadius:6, padding: x.now ? 3 : 4 }}>
                      <div style={{ color: x.now ? RC.navy : RC.muted, fontWeight: x.now ? 900 : 700, whiteSpace:"nowrap" }}>{x.label}</div>
                      <b style={{ color: x.excluded ? "#94a3b8" : scoreColor(x.v), fontSize:17, textDecoration: x.excluded && isNum(x.v) ? "line-through" : "none" }}>{isNum(x.v) ? shown2(x.v).toFixed(2) : "—"}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize:13, color:RC.muted, background:"#fff", border:`1px dashed ${RC.line}`, borderRadius:6, padding:"6px 10px" }}>Full month entry · no weekly breakdown</div>
              )}
              <div style={{ fontSize:13, color:RC.muted }}>Passing mark: <b style={{ color:RC.navy }}>4.00 / 5</b> · {weekly ? "Rating" : "Final"} = KRA 70% + Behavior 30%</div>
            </section>

            <section style={{ border:`1px solid ${RC.line}`, borderRadius:10, background:"#fff", overflow:"hidden" }}>
              <div style={{ background:RC.navy, color:"#fff", fontSize:14, fontWeight:900, letterSpacing:".12em", padding:"8px 14px" }}>{basisTitle}</div>
              <div style={{ display:"grid", gridTemplateColumns:"minmax(0, 1fr) auto 84px", columnGap:12, padding:"4px 14px", fontSize:15 }}>
                <span style={{ fontSize:12, fontWeight:800, color:RC.muted, padding:"4px 0" }}>METRIC</span>
                <span style={{ fontSize:12, fontWeight:800, color:RC.muted, padding:"4px 0", textAlign:"right" }}>RESULT</span>
                <span style={{ fontSize:12, fontWeight:800, color:RC.muted, padding:"4px 0", textAlign:"right" }}>TARGET</span>
                {basis.map(b => [
                  <span key={b.label + "l"} style={{ ...cellB, ...ellipsis }}>{b.label}</span>,
                  <b key={b.label + "v"} style={{ ...cellB, textAlign:"right", whiteSpace:"nowrap", color: b.val === "—" ? RC.faint : b.money ? RC.ink : b.warn ? RC.red : RC.green }}>{b.val}</b>,
                  <span key={b.label + "t"} style={{ ...cellB, textAlign:"right", color:RC.muted }}>{b.target}</span>,
                ])}
              </div>
            </section>

            <section style={{ border:`1px solid ${RC.line}`, borderRadius:10, background:"#fff", padding:"10px 14px" }}>
              <div style={{ fontSize:14, fontWeight:900, letterSpacing:".12em", color:RC.navy, marginBottom:6 }}>GRADING SCALE</div>
              <div style={{ display:"grid", gridTemplateColumns:"110px minmax(0, 1fr) auto", rowGap:5, columnGap:10, fontSize:14, alignItems:"center" }}>
                {GRADING_SCALE.map(g => [
                  <b key={g.label + "r"}>{g.range}</b>,
                  <span key={g.label + "c"} style={{ justifySelf:"start" }}><Chip d={g} /></span>,
                  <b key={g.label + "p"} style={{ color: g.pass ? RC.greenDark : g.min >= 3.5 ? RC.orangeDark : RC.redDark }}>{g.pass ? "Passed" : "Below passing"}</b>,
                ])}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
