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
    bi1: num(r.bi1), bi2: num(r.bi2), bi3: num(r.bi3), bi5: num(r.bi5),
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
const SIDEBAR_W = 400;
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

const SC = {
  navy:"#0f1f4b", ink:"#1e293b", muted:"#475569", faint:"#94a3b8", line:"#d9dee7",
  good:"#0f8a5f", goodBg:"#e4f5ef", goodBd:"#a7dcc8", goodChip:"#c8ecdf",
  bad:"#c0261c", badBg:"#fde6d2",
  warn:"#e07b00", warnBg:"#fdebd3",
  bar:"#1d4ed8", track:"#e5e9f0",
};
const scLabel = { fontSize:23, fontWeight:800, color:SC.navy, textTransform:"uppercase", letterSpacing:"0.01em", lineHeight:1.15 };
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

// Pools KPI + behavioral percentages; behavior items with equal scores are merged
// (e.g. "Behavior: Accountability & Initiative").
function scorecardHighlights(s) {
  const items = [
    { name:"Verified Calls",   val: isNum(s.verifiedPct) ? s.verifiedPct : gradePct(s.bi1) },
    { name:"Follow-Ups / RMO", val: s.rmoScore },
    { name:"ROAS Performance", val: s.convScore },
    { name:"RTS Compliance",   val: s.rtsScore },
    { name:"Upsell Rate",      val: s.upsScore },
    { name:"Delivery Success", val: s.dsrScore },
    { name:"ESC",              val: kpiPct(s.escKpi) },
    { name:"Sales Encoding Accuracy", val: s.salesEncPct },
    { name:"Accountability", group:"Behavior", val: gradePct(s.bi2) },
    { name:"Initiative",     group:"Behavior", val: gradePct(s.bi3) },
    { name:"Self-Care",      group:"Behavior", val: gradePct(s.bi5) },
  ].filter(i => isNum(i.val));

  const merged = [];
  items.forEach(i => {
    const twin = i.group && merged.find(m => m.group === i.group && Math.abs(m.val - i.val) < 0.005);
    if (twin) twin.names.push(i.name);
    else merged.push({ ...i, names:[i.name] });
  });
  const pool = merged.map(m => ({ label: m.group ? `${m.group}: ${m.names.join(" & ")}` : m.name, val: m.val }));

  const strengths = [...pool].sort((a,b) => b.val - a.val).slice(0, 3);
  const focus = pool.filter(p => !strengths.includes(p)).sort((a,b) => a.val - b.val).slice(0, 4);
  return { strengths, focus };
}

function ScCell({ children, first }) {
  return (
    <div style={{ height:"74%", minWidth:0, display:"flex", flexDirection:"column", justifyContent:"center", gap:4,
      padding: first ? "0 16px 0 0" : "0 16px", borderLeft: first ? "none" : `2px solid ${SC.line}` }}>
      {children}
    </div>
  );
}

function ScMark({ ok, near, size=26 }) {
  const look = ok ? { bg:SC.goodChip, fg:SC.good, ch:"✓" } : near ? { bg:SC.warnBg, fg:SC.warn, ch:"!" } : { bg:"#fbd9c9", fg:SC.bad, ch:"✕" };
  return (
    <span style={{ width:size, height:size, borderRadius:999, flexShrink:0, display:"inline-flex", alignItems:"center", justifyContent:"center",
      background:look.bg, color:look.fg, fontSize:size*0.62, fontWeight:900, lineHeight:1 }}>
      {look.ch}
    </span>
  );
}

function ScWeek({ week, label, rec, current, excluded, compact }) {
  const score = rec ? parseFloat(rec.final_score) : null;
  const has = isNum(score);
  const ok = has && scorePasses(score);
  const wb = has ? overallBand(scoreToPct(Number(score.toFixed(2)))) : "none";   // same 3 colours as the overall result
  const fg = excluded ? SC.faint : { none:SC.faint, pass:SC.good, near:SC.warn, fail:SC.bad }[wb];
  const badge = excluded ? "EXCLUDED" : !has ? "NO DATA" : compact ? (ok ? "MEETS" : "BELOW") : ok ? "MEETS STANDARD" : "BELOW STANDARD";
  return (
    <div style={{ position:"relative", flex:1, minWidth:0, height:112, borderRadius:12, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap: compact ? 5 : 6,
      background: excluded ? "repeating-linear-gradient(135deg,#f6f7fa 0 8px,#eef1f5 8px 16px)" : ok ? SC.goodBg : current ? "#f3f5fa" : "transparent",
      border: current ? `3px solid ${SC.navy}` : excluded ? `1.5px dashed ${SC.line}` : `1.5px solid ${ok ? SC.goodBd : "transparent"}` }}>
      {current && (
        <div style={{ position:"absolute", top:-13, padding:"2px 10px", borderRadius:999, background:SC.navy, color:"#fff", fontSize:12, fontWeight:800, letterSpacing:"0.06em" }}>THIS WEEK</div>
      )}
      <div style={{ fontSize: compact ? 17 : 21, fontWeight:800, color: excluded ? SC.faint : SC.navy, whiteSpace:"nowrap" }}>{(label || week).toUpperCase()}</div>
      <div style={{ fontSize: compact ? 27 : 32, fontWeight:900, lineHeight:1, color:fg, textDecoration: excluded && has ? "line-through" : "none", whiteSpace:"nowrap" }}>
        {has ? score.toFixed(2) : "—"} / 5
      </div>
      <div style={{ display:"inline-flex", alignItems:"center", gap:6, padding: compact ? "3px 10px" : "4px 12px", borderRadius:999, whiteSpace:"nowrap",
        background: excluded || !has ? "#eef1f5" : ok ? SC.goodChip : wb === "near" ? SC.warnBg : SC.badBg, fontSize: compact ? 12.5 : 14, fontWeight:800, color: excluded ? SC.muted : SC.navy }}>
        {has && !excluded && <ScMark ok={ok} near={wb === "near"} size={compact ? 16 : 18} />}
        {badge}
      </div>
    </div>
  );
}

function ScHighlights({ title, sub, bg, color, items, empty }) {
  return (
    <div style={{ minWidth:0 }}>
      <div style={{ background:bg, borderRadius:999, padding:"9px 20px", marginBottom:10, ...ellipsis }}>
        <span style={{ fontSize:21, fontWeight:900, color:SC.navy, textTransform:"uppercase" }}>{title} </span>
        <span style={{ fontSize:17, color:SC.ink }}>{sub}</span>
      </div>
      {items.length ? items.map(it => (
        <div key={it.label} style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", gap:12, padding:"5px 16px" }}>
          <span style={{ fontSize:20, fontWeight:600, color:SC.navy, minWidth:0, ...ellipsis }}>{it.label}</span>
          <span style={{ fontSize:24, fontWeight:800, color, flexShrink:0 }}>{fmtPct(it.val)}</span>
        </div>
      )) : <div style={{ fontSize:17, color:SC.faint, padding:"6px 16px" }}>{empty}</div>}
    </div>
  );
}

/**
 * kind:            "monthly" | "weekly"
 * csr:             CSR name
 * period:          e.g. "November 2026" or "November 2026 · Week 2"
 * s:               stats (computeMonthStats or recordToStats shape)
 * isMonthlySource: monthly only — data came from one full-month entry
 * byWeek:          { "Week 1": row, ... } for the weekly-scores row
 * currentWeek:     weekly only — highlights that week in the row
 * weekSlots:       range only — [{ key, label, rec, excluded }] shown instead of Weeks 1–4
 * insight, actionPlan, footer: text for the sidebar note
 * note:            optional line shown in the sidebar (e.g. which weeks were excluded and why)
 */
export function Scorecard({ kind = "monthly", csr, period, s, isMonthlySource = false, byWeek = null, currentWeek = null, weekSlots = null, insight, actionPlan, note, footer }) {
  const range = kind === "range";           // several weeks averaged (Weekly dashboard → Week Range)
  const weekly = kind === "weekly" || range;
  const pct = overallPct(s);
  const has = pct !== null;
  const pass = isPassing(pct);
  const band = overallBand(pct);
  const gap = has ? pct - PASSING_PCT : null;
  const verdict = !has ? "NO DATA" : pass ? "PASSED" : "BELOW PASSING";
  const tone = {
    none: { fg:SC.muted, bg:"#eef1f5" },
    pass: { fg:SC.good,  bg:SC.goodBg },   // 90% and up
    near: { fg:SC.warn,  bg:SC.warnBg },   // 85% – 89.99%
    fail: { fg:SC.bad,   bg:SC.badBg },    // under 85%
  }[band];
  const status = getStatus(s.finalScore);

  // Score row: same bands as the overall result, based on the score as displayed.
  //   ≥ 4.00/5 (≥ 90%) green · 3.50–3.99 (85–89.99%) orange · < 3.50 (< 85%) red
  const scoreShown = isNum(s.finalScore) ? Number(s.finalScore.toFixed(2)) : null;
  const scorePct   = scoreShown === null ? null : round2(scoreToPct(scoreShown));
  const scoreBand  = overallBand(scorePct);
  const BAND_LOOK = {
    none: { fg:SC.faint, bg:"#eef1f5",  bd:SC.line },
    pass: { fg:SC.good,  bg:SC.goodBg,  bd:SC.goodBd },
    near: { fg:SC.warn,  bg:SC.warnBg,  bd:"#f6c48a" },
    fail: { fg:SC.bad,   bg:SC.badBg,   bd:"#f3b4a8" },
  };
  const scoreLook = BAND_LOOK[scoreBand];
  const { strengths, focus } = scorecardHighlights(s);

  // Long names shrink so they always fit on one line.
  const nameSize = Math.max(30, Math.min(52, Math.floor(700 / (0.66 * Math.max(csr.length, 1)))));
  const bigPct = (v, base) => { const t = fmtPct(v); return { text:t, size: t.length > 6 ? base - 8 : base }; };
  const overallTxt = bigPct(pct, 60);
  const kraTxt = bigPct(scalePct(s.kraTotal), 50);
  const biTxt  = bigPct(scalePct(s.biScore), 50);

  const basisWord = isMonthlySource ? "Total" : "Avg";
  const basisTitle = range ? "RANGE AVG BASIS" : weekly ? "WEEKLY BASIS" : `MONTHLY ${basisWord.toUpperCase()} BASIS`;
  const moneyPrefix = range ? "Avg " : weekly ? "" : `${basisWord} `;
  const rtsP = isNum(s.rtsRaw) ? s.rtsRaw * 100 : null;
  const dsrP = isNum(s.dsrRaw) ? s.dsrRaw * 100 : null;
  const rmoP = ratePct(s.rmoRaw);
  const upsP = ratePct(s.upsRaw);
  const B = BASIS_TARGETS;
  const basis = [
    { icon:"🚚", label:"RTS %",             val: fmtPct(rtsP),  warn: isNum(rtsP) && rtsP > B.rtsMaxPct },
    { icon:"✅", label:"Delivery Success",  val: fmtPct(dsrP),  warn: isNum(dsrP) && dsrP < B.dsrMinPct },
    { icon:"📞", label:"Weekly RMO Rate",   val: fmtPct(rmoP),  warn: isNum(rmoP) && rmoP < B.rmoMinPct },
    { icon:"⭐", label:"ESC Points",        val: isNum(s.escPoints) ? s.escPoints.toFixed(1) : "—", warn: isNum(s.escPoints) && s.escPoints < B.escMin },
    { icon:"📈", label:"Conversion (ROAS)", val: isNum(s.convRoas) ? s.convRoas.toFixed(2) : "—",   warn: isNum(s.convRoas) && s.convRoas < B.roasMin },
    { icon:"🏷️", label:"Upsell Rate",       val: fmtPct(upsP),  warn: isNum(upsP) && upsP < B.upsMinPct },
    { icon:"📦", label:`${moneyPrefix}Delivered`, val: fmtPeso(s.delivered), money:true },
    { icon:"↩️", label:`${moneyPrefix}Returned`,  val: fmtPeso(s.returned),  money:true },
  ];
  const cats = [
    { label:"Business Process",   pct: scalePct(s.kraBP) },
    { label:"Customer",           pct: scalePct(s.kraCust) },
    { label:"People Development", pct: scalePct(s.kraPlp) },
    { label:"Financial",          pct: scalePct(s.kraFin) },
  ];
  const scoreLabel = range ? "Range Average Score" : weekly ? "Weekly Score" : isMonthlySource ? "Monthly Score" : "Monthly Average Score";
  const weeksLabel = range ? "Weeks in Range" : weekly ? "Weeks This Month" : "Weekly Scores";
  const nextNoun = range ? "period" : weekly ? "week" : "month";
  const footerText = footer ?? (isMonthlySource ? "Monthly entry" : `Weekly average · ${s.weeksPresent}/4 weeks`);
  const showFullMonth = !weekly && (isMonthlySource || !byWeek);
  const rule = `1.5px solid ${SC.line}`;

  return (
    <div className="print-area" style={{
      width:CANVAS_W, height:CANVAS_H, boxSizing:"border-box", overflow:"hidden",
      padding:"24px 32px", background:"#fff", color:SC.ink,
      fontFamily:"'Inter','DM Sans',system-ui,sans-serif",
      display:"grid", gridTemplateColumns:`1fr ${SIDEBAR_W}px`, gridTemplateRows:"128px 1fr", columnGap:24, rowGap:14,
    }}>
      {/* ── HEADER ── */}
      <header style={{ gridColumn:"1 / -1", display:"flex", alignItems:"center", gap:28, borderBottom:`2px solid ${SC.line}`, paddingBottom:8 }}>
        <div style={{ maxWidth:720, minWidth:0 }}>
          <div style={{ fontSize:24, fontWeight:800, color:SC.navy }}>{range ? "WEEK RANGE" : weekly ? "WEEKLY" : "MONTHLY"} EMPLOYEE SCORECARD</div>
          <div style={{ fontSize:nameSize, fontWeight:900, color:SC.navy, lineHeight:1.08, ...ellipsis }}>{csr}</div>
          <div style={{ fontSize:24, fontWeight:600, color:SC.ink, marginTop:2, ...ellipsis }}>{String(period).toUpperCase()}</div>
        </div>
        <div style={{ width:2, alignSelf:"stretch", background:SC.line, margin:"8px 0" }} />
        <div style={{ flex:1, display:"flex", justifyContent:"center" }}>
          <div style={{ padding:"8px 46px", borderRadius:999, background:tone.bg, color:tone.fg, fontSize:58, fontWeight:900, whiteSpace:"nowrap" }}>{verdict}</div>
        </div>
      </header>

      {/* ── MAIN COLUMN ── */}
      <main style={{ display:"flex", flexDirection:"column", minWidth:0, minHeight:0 }}>
        {/* Overall result row */}
        <div style={{ height:116, flexShrink:0, display:"grid", gridTemplateColumns:"1fr 1.15fr 1fr 1fr", alignItems:"center", borderBottom:rule }}>
          <ScCell first>
            <div style={scLabel}>Overall Result</div>
            <div style={{ fontSize:overallTxt.size, fontWeight:900, lineHeight:1, color: has ? tone.fg : SC.faint }}>{overallTxt.text}</div>
          </ScCell>
          <ScCell>
            <div style={{ fontSize:16.5, fontWeight:700, color:SC.ink, whiteSpace:"nowrap" }}>Passing standard: 4.0/5 or {PASSING_PCT}%</div>
            <div style={{ fontSize:22, fontWeight:800, lineHeight:1.2, color: has ? tone.fg : SC.faint }}>
              {has ? `${Math.abs(gap).toFixed(2)} percentage points ${gap >= 0 ? "above" : "below"} passing` : "No overall result yet"}
            </div>
          </ScCell>
          <ScCell>
            <div style={scLabel}>KRA Score</div>
            <div style={{ fontSize:kraTxt.size, fontWeight:900, lineHeight:1, color:SC.navy }}>{kraTxt.text}</div>
          </ScCell>
          <ScCell>
            <div style={scLabel}>Behavior Score</div>
            <div style={{ fontSize:biTxt.size, fontWeight:900, lineHeight:1, color:SC.navy }}>{biTxt.text}</div>
          </ScCell>
        </div>

        {/* Score row */}
        <div style={{ height:66, flexShrink:0, display:"flex", alignItems:"center", gap:28, borderBottom:rule }}>
          <div style={{ ...scLabel, width:340 }}>{scoreLabel}</div>
          <div style={{ width:2, height:36, background:SC.line }} />
          <div style={{ fontSize:46, fontWeight:900, color:scoreLook.fg }}>{scoreShown === null ? "—" : scoreShown.toFixed(2)} / 5</div>
          {scorePct !== null && (
            <span title="Equivalent percentage on the grade scale (4.0/5 = 90%)"
              style={{ padding:"5px 14px", borderRadius:999, background:scoreLook.bg, border:`1.5px solid ${scoreLook.bd}`, color:scoreLook.fg, fontSize:20, fontWeight:900 }}>
              = {scorePct.toFixed(2)}%
            </span>
          )}
          <span style={{ marginLeft:"auto", padding:"6px 16px", borderRadius:999, background:scoreLook.bg, border:`1.5px solid ${scoreLook.bd}`, color:scoreLook.fg, fontSize:17, fontWeight:800 }}>
            {status.label}
          </span>
        </div>

        {/* Weekly scores row */}
        <div style={{ height:134, flexShrink:0, display:"flex", alignItems:"center", gap:12, borderBottom:rule }}>
          <div style={{ ...scLabel, width:200, flexShrink:0, alignSelf:"flex-start", paddingTop:14 }}>{weeksLabel}</div>
          {showFullMonth ? (
            <div style={{ flex:1, height:104, borderRadius:12, background:"#eff4ff", border:"1.5px solid #bfd0fb", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:6 }}>
              <div style={{ fontSize:24, fontWeight:800, color:SC.navy }}>📋 Full month entry · Weeks 1–4 combined</div>
              <div style={{ fontSize:16, color:SC.muted }}>Submitted via the Monthly Data Entry form, so there are no separate weekly scores.</div>
            </div>
          ) : weekSlots ? weekSlots.map(w => <ScWeek key={w.key} week={w.label} label={w.label} rec={w.rec} excluded={w.excluded} compact={weekSlots.length > 4} />)
            : WEEKS.map(w => <ScWeek key={w} week={w} rec={byWeek ? byWeek[w] : null} current={weekly && w === currentWeek} />)}
        </div>

        {/* Legend */}
        <div style={{ height:48, flexShrink:0, margin:"12px 0", display:"flex", alignItems:"center", border:`1.5px solid ${SC.navy}`, borderRadius:10, overflow:"hidden", fontSize:17, color:SC.ink }}>
          <div style={{ background:SC.navy, color:"#fff", fontWeight:800, fontSize:19, padding:"0 20px", height:"100%", display:"flex", alignItems:"center" }}>LEGEND</div>
          <div style={{ display:"flex", alignItems:"center", gap:8, padding:"0 16px", ...ellipsis }}>
            <ScMark ok size={24} /> <span><b>PASSING:</b> 4.0/5 = {PASSING_PCT}% or higher</span>
          </div>
          <div style={{ width:1.5, height:26, background:SC.line }} />
          <div style={{ display:"flex", alignItems:"center", gap:8, padding:"0 16px", ...ellipsis }}>
            <ScMark near size={24} /> <span><b>NEAR:</b> {NEAR_PASS_PCT}% – {(PASSING_PCT - 0.01).toFixed(2)}%</span>
          </div>
          <div style={{ width:1.5, height:26, background:SC.line }} />
          <div style={{ display:"flex", alignItems:"center", gap:8, padding:"0 16px", ...ellipsis }}>
            <ScMark ok={false} size={24} /> <span><b>BELOW:</b> under {NEAR_PASS_PCT}%</span>
          </div>
        </div>

        {/* Category scores */}
        <div style={{ height:196, flexShrink:0, borderBottom:rule }}>
          <div style={{ ...scLabel, fontSize:25, marginBottom:6 }}>Category Scores</div>
          {cats.map(c => (
            <div key={c.label} style={{ display:"grid", gridTemplateColumns:"270px 1fr 130px", alignItems:"center", height:33 }}>
              <span style={{ fontSize:21, fontWeight:600, color:SC.navy, paddingLeft:20 }}>{c.label}</span>
              <div style={{ height:15, background:SC.track, borderRadius:999, overflow:"hidden" }}>
                <div style={{ height:"100%", width:`${isNum(c.pct) ? Math.min(c.pct, 100) : 0}%`, background:SC.bar, borderRadius:999 }} />
              </div>
              <span style={{ fontSize:22, fontWeight:800, color: isNum(c.pct) ? SC.navy : SC.faint, textAlign:"right" }}>{fmtPct(c.pct)}</span>
            </div>
          ))}
          <div style={{ fontSize:15, fontStyle:"italic", color:SC.muted, textAlign:"center", marginTop:6 }}>
            Category percentages shown for comparison; the {PASSING_PCT}% passing standard applies to the overall result.
          </div>
        </div>

        {/* Strengths / priority focus */}
        <div style={{ flex:1, minHeight:0, display:"grid", gridTemplateColumns:"1fr 2px 1fr", columnGap:20, paddingTop:14 }}>
          <ScHighlights title="Strengths:" sub="Areas of strong performance." bg={SC.goodBg} color={SC.good} items={strengths} empty="Not enough KPI data yet." />
          <div style={{ background:SC.line }} />
          <ScHighlights title="Priority Focus:" sub={`Areas to improve next ${nextNoun}.`} bg={SC.warnBg} color={SC.warn} items={focus} empty="No other KPIs to review." />
        </div>
      </main>

      {/* ── SIDEBAR ── */}
      <aside style={{ display:"flex", flexDirection:"column", gap:14, minWidth:0, minHeight:0 }}>
        <div style={{ border:"1.5px solid #c9d1de", borderRadius:16, padding:"10px 14px 4px" }}>
          <div style={{ background:SC.navy, color:"#fff", borderRadius:10, textAlign:"center", fontSize:25, fontWeight:800, padding:"11px 0", marginBottom:2 }}>
            {basisTitle}
          </div>
          {basis.map((b, i) => (
            <div key={b.label} style={{ display:"flex", alignItems:"center", gap:12, height:61, padding:"0 4px", borderBottom: i < basis.length - 1 ? rule : "none" }}>
              <span style={{ fontSize:24, width:30, textAlign:"center", flexShrink:0 }}>{b.icon}</span>
              <span style={{ fontSize:20, color:SC.ink, flex:1, minWidth:0, ...ellipsis }}>{b.label}</span>
              <span style={{ fontSize: b.money ? (b.val.length > 12 ? 18 : 22) : 26, fontWeight:800, whiteSpace:"nowrap", color: b.val === "—" ? SC.faint : b.warn ? SC.bad : SC.good }}>{b.val}</span>
            </div>
          ))}
        </div>
        <div style={{ flex:1, minHeight:0, overflow:"hidden", background:"#f6f8fb", border:rule, borderRadius:16, padding:"14px 18px", display:"flex", flexDirection:"column", gap:10 }}>
          <div style={{ fontSize:15, fontWeight:800, color:SC.navy, letterSpacing:"0.08em" }}>❝ {range ? "RANGE" : weekly ? "WEEKLY" : "MONTHLY"} INSIGHT</div>
          <p style={{ fontSize:15, lineHeight:1.45, color:SC.ink, margin:0 }}>{insight}</p>
          {actionPlan && <p style={{ fontSize:15, lineHeight:1.45, color:SC.ink, margin:0 }}><b style={{ color:SC.navy }}>🎯 Action plan:</b> {actionPlan}</p>}
          {note && <p style={{ fontSize:13.5, lineHeight:1.4, color:SC.bad, margin:0, padding:"8px 10px", background:"#fff", border:`1px dashed #f3b4a8`, borderRadius:8 }}>⚠ {note}</p>}
          <div style={{ marginTop:"auto", fontSize:12, color:SC.faint, ...ellipsis }}>
            {footerText} · Generated {new Date().toLocaleDateString()}
          </div>
        </div>
      </aside>
    </div>
  );
}
