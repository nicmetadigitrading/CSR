import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from "react";
import { supabase } from "./supabaseClient";
import { isEntryEditor } from "./authHelpers";
import MonthlyDataEntryForm from "./MonthlyDataEntryForm";
import DataEntryForm from "./DataEntryForm";

const DEFAULT_CSR_NAMES = [
  "ALPHE BALAKID","CEDRIC JOSH DENIEGA","CHYNNA TORNO","ERVIN ESCARDA",
  "FRANZGIAN CASTOR","JERALD BYRON CEPE","KATE VALEIZZE HOPE PEDARSE",
  "KENNETH ELBANBUENA","LANCE BORLADO","PRINCESS ALEYAH BORLADO",
  "RACHEL HATE","RAINE CHAVEZ","RAZEL HILA","RHEA MAE TUGADO",
  "ROXANNE SOLIS","VENICE CUATON","YANO HITOSIS","ANGELO PROVIDO",
];

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

const WEEKS = ["Week 1","Week 2","Week 3","Week 4"];

const QUARTERS = {
  Q1: ["January","February","March"],
  Q2: ["April","May","June"],
  Q3: ["July","August","September"],
  Q4: ["October","November","December"],
};
const quarterRange = (q) => `${QUARTERS[q][0].slice(0,3)}–${QUARTERS[q][2].slice(0,3)}`;
const currentQuarter = () => "Q" + (Math.floor(new Date().getMonth() / 3) + 1);

// Inclusive month range by index; wraps past December (e.g. Nov → Feb).
function monthsBetween(fromIdx, toIdx) {
  const out = [];
  let i = fromIdx;
  for (let n = 0; n < 12; n++) {
    out.push(MONTHS[i]);
    if (i === toIdx) break;
    i = (i + 1) % 12;
  }
  return out;
}
const rangeShort = (months) =>
  months.length === 1 ? months[0].slice(0,3) : `${months[0].slice(0,3)}–${months[months.length-1].slice(0,3)}`;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function scalePct(val) { const v = parseFloat(val); return isNaN(v) ? null : (v / 5) * 100; }
function kpiPct(val)   { const v = parseFloat(val); return isNaN(v) ? null : v * 100; }
function gradePct(val) { const v = parseFloat(val); return isNaN(v) ? null : (v / 5) * 100; }
function fmt(val, d=2) { return val !== null && val !== undefined ? parseFloat(val).toFixed(d) : "—"; }
function fmtPct(val, d=2) { return val !== null && val !== undefined ? parseFloat(val).toFixed(d) + "%" : "—"; }
const isNum = (v) => v !== null && v !== undefined && !isNaN(v);
const ratePct = (v) => !isNum(v) ? null : (v > 1 ? v : v * 100); // handles 0.62 or 62

// Philippine peso, e.g. ₱1,234,567.89
const PHP_FMT = new Intl.NumberFormat("en-PH", { style:"currency", currency:"PHP", minimumFractionDigits:2, maximumFractionDigits:2 });
const fmtPeso = (v) => isNum(v) ? PHP_FMT.format(v) : "—";

// ── Overall % (KRA + Behavioral, out of 100%) ──
// Passing standard: 4.0/5, equivalent to 90% overall.
const PASSING_PCT = 90;
const KRA_WEIGHT  = 0.5;
const BI_WEIGHT   = 0.5;
function overallPct(s) {
  if (!s) return null;
  const k = scalePct(s.kraTotal), b = scalePct(s.biScore);
  if (k === null && b === null) return null;
  if (k === null) return b;
  if (b === null) return k;
  return (k * KRA_WEIGHT + b * BI_WEIGHT) / (KRA_WEIGHT + BI_WEIGHT);
}
const isPassing = (pct) => isNum(pct) && pct >= PASSING_PCT;

function getStatus(score) {
  if (score === null || score === undefined) return { label:"No Data", color:"#94a3b8", bg:"#f1f5f9", border:"#e2e8f0" };
  if (score >= 4.5) return { label:"Outstanding",      color:"#16a34a", bg:"#f0fdf4", border:"#bbf7d0" };
  if (score >= 4.0) return { label:"Good Performance", color:"#65a30d", bg:"#f7fee7", border:"#d9f99d" };
  if (score >= 3.5) return { label:"Needs Monitoring", color:"#d97706", bg:"#fffbeb", border:"#fde68a" };
  if (score >= 3.0) return { label:"For Coaching",     color:"#ea580c", bg:"#fff7ed", border:"#fed7aa" };
  return               { label:"Critical",             color:"#dc2626", bg:"#fef2f2", border:"#fecaca" };
}

function autoMonthlyInsight(score, weeksPresent, isMonthly) {
  const missing = isMonthly ? 0 : 4 - weeksPresent;
  const base = score === null ? "Insufficient data for this month." :
    score >= 4.5 ? "Outstanding monthly performance! Consistently excellent. This CSR is a model performer." :
    score >= 4.0 ? "Good monthly performance. Strong consistency shown. Minor areas for improvement remain." :
    score >= 3.5 ? "Needs monitoring this month. Performance is inconsistent. Focus on discipline and consistency." :
    score >= 3.0 ? "Below target. Coaching intervention is recommended before next month's evaluation period." :
    "Critical monthly performance. Immediate structured coaching plan is required.";
  return missing > 0 ? `${base} (${missing} week${missing > 1 ? "s" : ""} missing data)` : base;
}

function autoQuarterlyInsight(score, monthsPresent, totalMonths = 3, noun = "quarter") {
  const missing = totalMonths - monthsPresent;
  const base = score === null ? `Insufficient data for this ${noun}.` :
    score >= 4.5 ? `Outstanding ${noun}! Excellence sustained across the whole period. A model performer.` :
    score >= 4.0 ? `Good performance this ${noun} with solid consistency. A few KPIs can still be lifted.` :
    score >= 3.5 ? `Needs monitoring this ${noun}. Results swing month to month — focus on consistency.` :
    score >= 3.0 ? `Below target for the ${noun}. A structured coaching plan is recommended for the next ${noun}.` :
    `Critical performance this ${noun}. Immediate intervention and close TL follow-up are required.`;
  return missing > 0 ? `${base} (${missing} month${missing > 1 ? "s" : ""} missing data)` : base;
}

function autoStrengths(avg) {
  const kpis = [
    { name:"ROAS/Conversion",  val: avg.convScore },
    { name:"RMO Follow-ups",   val: avg.rmoScore },
    { name:"RTS Compliance",   val: avg.rtsScore },
    { name:"Delivery Success", val: avg.dsrScore },
    { name:"Upsell Rate",      val: avg.upsScore },
  ].filter(k => k.val !== null).sort((a,b) => b.val - a.val);
  return kpis.slice(0,3).map(k => k.name).join(", ") || "Consistent effort across all areas.";
}

function autoOpportunities(avg) {
  const kpis = [
    { name:"ROAS/Conversion",  val: avg.convScore },
    { name:"RMO Follow-ups",   val: avg.rmoScore },
    { name:"RTS Compliance",   val: avg.rtsScore },
    { name:"Delivery Success", val: avg.dsrScore },
    { name:"Upsell Rate",      val: avg.upsScore },
  ].filter(k => k.val !== null && k.val < 80).sort((a,b) => a.val - b.val);
  return kpis.length > 0
    ? `Improve ${kpis.slice(0,2).map(k => k.name).join(" and ")} to reach the next tier.`
    : "Maintain current performance levels and push for consistency.";
}

function autoActionPlan(score) {
  if (score === null) return "Enter monthly data to generate a complete action plan.";
  if (score >= 4.5) return "Continue excellent practices. Consider mentoring lower-performing teammates.";
  if (score >= 4.0) return "Focus on your weakest KPI. Set a weekly target and track progress daily.";
  if (score >= 3.5) return "Schedule a monthly 1-on-1 with your TL. Review call recordings and identify patterns.";
  return "Follow structured coaching plan. Attend daily check-ins with your Team Leader.";
}

// ─── STAT COMPUTATION ─────────────────────────────────────────────────────────
// Computes one month's stats from either the monthly entry (preferred) or weekly entries.
function computeMonthStats(weeklyRecords, monthlyRecord) {
  if (monthlyRecord) {
    const r = monthlyRecord;
    return {
      isMonthlySource: true,
      weeksPresent: 4,
      byWeek: null,
      finalScore:   parseFloat(r.final_score)  || null,
      kraTotal:     parseFloat(r.kra_total)    || null,
      biScore:      parseFloat(r.bi_score)     || null,
      kraBP:        parseFloat(r.kra_bp)       || null,
      kraCust:      parseFloat(r.kra_customer) || null,
      kraPlp:       parseFloat(r.kra_people)   || null,
      kraFin:       parseFloat(r.kra_financial)|| null,
      bi1:          parseFloat(r.bi1)          || null,
      bi2:          parseFloat(r.bi2)          || null,
      bi3:          parseFloat(r.bi3)          || null,
      bi5:          parseFloat(r.bi5)          || null,
      rmoKpi:       parseFloat(r.rmo_kpi_score)              || null,
      rtsKpi:       parseFloat(r.rts_kpi_score)              || null,
      convKpi:      parseFloat(r.conversion_kpi_score)       || null,
      dsrKpi:       parseFloat(r.delivery_success_kpi_score) || null,
      upsKpi:       parseFloat(r.upsell_kpi_score)           || null,
      escKpi:       parseFloat(r.esc_kpi_score)              || null,
      rmoScore:     kpiPct(parseFloat(r.rmo_kpi_score)              || null),
      rtsScore:     kpiPct(parseFloat(r.rts_kpi_score)              || null),
      convScore:    kpiPct(parseFloat(r.conversion_kpi_score)       || null),
      dsrScore:     kpiPct(parseFloat(r.delivery_success_kpi_score) || null),
      upsScore:     kpiPct(parseFloat(r.upsell_kpi_score)           || null),
      delivered:    parseFloat(r.delivered)       || null,
      returned:     parseFloat(r.returned)        || null,
      forReturn:    parseFloat(r.for_return)      || null,
      escPoints:    parseFloat(r.esc_points)      || null,
      convRoas:     parseFloat(r.conversion_roas) || null,
      rtsRaw:       parseFloat(r.rts_pct)                  || null,
      dsrRaw:       parseFloat(r.delivery_success_rate)    || null,
      rmoRaw:       parseFloat(r.weekly_rmo_rate)          || null,
      upsRaw:       parseFloat(r.upsell_rate)              || null,
      // Month totals (used by quarterly roll-up)
      deliveredTotal: parseFloat(r.delivered)  || null,
      returnedTotal:  parseFloat(r.returned)   || null,
      forReturnTotal: parseFloat(r.for_return) || null,
    };
  }

  if (!weeklyRecords || !weeklyRecords.length) return null;

  // Latest record per week
  const byWeek = {};
  weeklyRecords.forEach(r => {
    if (!byWeek[r.week] || new Date(r.created_at) > new Date(byWeek[r.week].created_at)) {
      byWeek[r.week] = r;
    }
  });
  const weekRecs = Object.values(byWeek);

  const vals = (key) => weekRecs.map(r => parseFloat(r[key])).filter(v => !isNaN(v));
  const avgF = (key) => { const v = vals(key); return v.length ? v.reduce((a,b) => a+b, 0) / v.length : null; };
  const sumF = (key) => { const v = vals(key); return v.length ? v.reduce((a,b) => a+b, 0) : null; };

  return {
    isMonthlySource: false,
    weeksPresent: weekRecs.length,
    byWeek,
    finalScore: avgF("final_score"),
    kraTotal:   avgF("kra_total"),
    biScore:    avgF("bi_score"),
    kraBP:      avgF("kra_bp"),
    kraCust:    avgF("kra_customer"),
    kraPlp:     avgF("kra_people"),
    kraFin:     avgF("kra_financial"),
    bi1: avgF("bi1"), bi2: avgF("bi2"), bi3: avgF("bi3"), bi5: avgF("bi5"),
    rmoKpi:  avgF("rmo_kpi_score"),
    rtsKpi:  avgF("rts_kpi_score"),
    convKpi: avgF("conversion_kpi_score"),
    dsrKpi:  avgF("delivery_success_kpi_score"),
    upsKpi:  avgF("upsell_kpi_score"),
    escKpi:  avgF("esc_kpi_score"),
    rmoScore:  kpiPct(avgF("rmo_kpi_score")),
    rtsScore:  kpiPct(avgF("rts_kpi_score")),
    convScore: kpiPct(avgF("conversion_kpi_score")),
    dsrScore:  kpiPct(avgF("delivery_success_kpi_score")),
    upsScore:  kpiPct(avgF("upsell_kpi_score")),
    delivered: avgF("delivered"),
    returned:  avgF("returned"),
    forReturn: avgF("for_return"),
    escPoints: avgF("esc_points"),
    convRoas:  avgF("conversion_roas"),
    rtsRaw:    avgF("rts_pct"),
    dsrRaw:    avgF("delivery_success_rate"),
    rmoRaw:    avgF("weekly_rmo_rate"),
    upsRaw:    avgF("upsell_rate"),
    deliveredTotal: sumF("delivered"),
    returnedTotal:  sumF("returned"),
    forReturnTotal: sumF("for_return"),
  };
}

const AVG_KEYS = [
  "finalScore","kraTotal","biScore","kraBP","kraCust","kraPlp","kraFin",
  "bi1","bi2","bi3","bi5","rmoKpi","rtsKpi","convKpi","dsrKpi","upsKpi","escKpi",
  "rmoScore","rtsScore","convScore","dsrScore","upsScore",
  "escPoints","convRoas","rtsRaw","dsrRaw","rmoRaw","upsRaw",
];
const SUM_KEYS = ["deliveredTotal","returnedTotal","forReturnTotal"];

// Quarter = average of the months that have data (scores/rates), sum for volumes.
function computeQuarterStats(byMonth, months) {
  const present = months.filter(m => byMonth[m]);
  if (!present.length) return null;
  const out = { monthsPresent: present.length, byMonth, months };
  AVG_KEYS.forEach(k => {
    const v = present.map(m => byMonth[m][k]).filter(isNum);
    out[k] = v.length ? v.reduce((a,b) => a+b, 0) / v.length : null;
  });
  SUM_KEYS.forEach(k => {
    const v = present.map(m => byMonth[m][k]).filter(isNum);
    out[k] = v.length ? v.reduce((a,b) => a+b, 0) : null;
  });
  return out;
}

function buildQuarter(weeklyRows, monthlyRows, months) {
  const latestMonthly = {};
  monthlyRows.forEach(r => {
    if (!latestMonthly[r.month] || new Date(r.created_at) > new Date(latestMonthly[r.month].created_at)) {
      latestMonthly[r.month] = r;
    }
  });
  const byMonth = {};
  months.forEach(m => {
    byMonth[m] = computeMonthStats(weeklyRows.filter(r => r.month === m), latestMonthly[m] || null);
  });
  return computeQuarterStats(byMonth, months);
}

const sourceLabel = (s) => !s ? "No data" : s.isMonthlySource ? "Monthly entry" : `Weekly (${s.weeksPresent}/4)`;

// ─── EXPORT ───────────────────────────────────────────────────────────────────
const r2 = (v) => isNum(v) ? Math.round(v * 100) / 100 : "";

const EXPORT_METRICS = [
  { label:"Final Score (/5)",                  get:s => s.finalScore },
  { label:"Status",                            get:s => getStatus(s.finalScore).label, text:true },
  { label:"KRA Scale (/5)",                    get:s => s.kraTotal },
  { label:"KRA Score %",                       get:s => scalePct(s.kraTotal) },
  { label:"Behavioral Scale (/5)",             get:s => s.biScore },
  { label:"Behavioral Score %",                get:s => scalePct(s.biScore) },
  { label:`Overall % (KRA ${KRA_WEIGHT*100}% + Behavioral ${BI_WEIGHT*100}%)`, get:s => overallPct(s) },
  { label:`Passed (>= ${PASSING_PCT}%)`,       get:s => { const p = overallPct(s); return p === null ? "No data" : isPassing(p) ? "PASSED" : "BELOW PASSING"; }, text:true },
  { label:"KRA - Business Process %",          get:s => scalePct(s.kraBP) },
  { label:"KRA - Customer %",                  get:s => scalePct(s.kraCust) },
  { label:"KRA - People Development %",        get:s => scalePct(s.kraPlp) },
  { label:"KRA - Financial %",                 get:s => scalePct(s.kraFin) },
  { label:"BI - Attendance & Reliability %",   get:s => gradePct(s.bi1) },
  { label:"BI - Accountability & Compliance %",get:s => gradePct(s.bi2) },
  { label:"BI - Initiative & Adaptability %",  get:s => gradePct(s.bi3) },
  { label:"BI - Extreme Self-Care %",          get:s => gradePct(s.bi5) },
  { label:"KPI - Follow-Ups / RMO %",          get:s => s.rmoScore },
  { label:"KPI - ROAS Performance %",          get:s => s.convScore },
  { label:"KPI - RTS Compliance %",            get:s => s.rtsScore },
  { label:"KPI - Upsell Rate %",               get:s => s.upsScore },
  { label:"KPI - Delivery Success %",          get:s => s.dsrScore },
  { label:"RTS %",                             get:s => isNum(s.rtsRaw) ? s.rtsRaw * 100 : null },
  { label:"Delivery Success Rate %",           get:s => isNum(s.dsrRaw) ? s.dsrRaw * 100 : null },
  { label:"RMO Rate %",                        get:s => ratePct(s.rmoRaw) },
  { label:"Upsell Rate %",                     get:s => ratePct(s.upsRaw) },
  { label:"ESC Points",                        get:s => s.escPoints },
  { label:"Conversion (ROAS)",                 get:s => s.convRoas },
  { label:"Delivered (PHP total)",             get:s => s.deliveredTotal },
  { label:"Returned (PHP total)",              get:s => s.returnedTotal },
  { label:"For Return (total)",                get:s => s.forReturnTotal },
];
const metricCell = (m, s) => !s ? "" : m.text ? m.get(s) : r2(m.get(s));

function toCSV(rows) {
  return rows.map(row => row.map(c => {
    const s = c === null || c === undefined ? "" : String(c);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\r\n");
}

function downloadCSV(filename, rows) {
  // BOM so Excel opens UTF-8 correctly
  const blob = new Blob(["﻿" + toCSV(rows)], { type:"text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (s) => s.replace(/[^\w-]+/g, "_");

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

// Saves ONLY the scorecard element as one PNG (no app nav, no buttons, no page breaks).
// The monthly card is a fixed 1536 × 1024 canvas, so its PNG is always 3:2
// (3072 × 2048 at pixelRatio 2), whatever the screen size.
async function saveElementAsImage(el, filename) {
  if (!el) return;
  const lib = await loadHtmlToImage();

  // Let wide tables expand so nothing is cut off by horizontal scroll.
  const scrollers = Array.from(el.querySelectorAll("*")).filter(n => n.style && n.style.overflowX === "auto");
  scrollers.forEach(n => { n.dataset.prevOverflow = n.style.overflowX; n.style.overflowX = "visible"; });

  const width  = Math.max(el.scrollWidth, el.offsetWidth);
  const height = el.scrollHeight;
  const opts = {
    backgroundColor: "#f8fafc",
    pixelRatio: 2,                 // sharp text when zoomed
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

// ─── SHARED STYLES ────────────────────────────────────────────────────────────
const card = (extra={}) => ({
  background:"#fff", border:"1px solid #e2e8f0", borderRadius:12,
  padding:18, boxShadow:"none", ...extra,
});

const sectionLabel = (color) => ({
  fontSize:11, fontWeight:800, color, letterSpacing:"0.08em",
  textTransform:"uppercase", marginBottom:12, display:"flex", alignItems:"center", gap:6,
});

const PRINT_CSS = `
@media print {
  .no-print { display:none !important; }
  body { background:#fff !important; }
  .print-area { padding:0 !important; max-width:none !important; }
  .print-area > div { break-inside: avoid; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @page { size: A4; margin: 10mm; }
}`;

// ─── SUB COMPONENTS (used by the quarterly / range view) ──────────────────────
function ScoreRing({ score }) {
  const status = getStatus(score);
  return (
    <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-start", gap:6, minWidth:150 }}>
      <div style={{ display:"flex", alignItems:"baseline", gap:6 }}>
        <span style={{ fontSize:34, fontWeight:900, color:"#1e293b", lineHeight:1 }}>{score !== null ? score.toFixed(2) : "—"}</span>
        <span style={{ fontSize:13, color:"#64748b" }}>/ 5.00</span>
      </div>
      <span style={{ padding:"4px 10px", borderRadius:999, background:status.bg, border:`1px solid ${status.border}`, fontSize:11, fontWeight:700, color:status.color }}>
        {score === null ? "No data" : score >= 4.0 ? "Meets passing standard" : "Below passing standard"}
      </span>
    </div>
  );
}

function KpiBar({ label, value, target=80 }) {
  if (value === null || value === undefined) return (
    <div style={{ marginBottom:10 }}>
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
        <span style={{ fontSize:12, color:"#64748b" }}>{label}</span>
        <span style={{ fontSize:12, color:"#cbd5e1" }}>—</span>
      </div>
      <div style={{ height:6, background:"#e2e8f0", borderRadius:999 }} />
    </div>
  );
  const capped = Math.min(value, 100);
  const color = value >= target ? "#16a34a" : value >= target*0.8 ? "#d97706" : "#dc2626";
  return (
    <div style={{ marginBottom:10 }}>
      <div style={{ display:"flex", justifyContent:"space-between", marginBottom:4 }}>
        <span style={{ fontSize:12, color:"#475569" }}>{label}</span>
        <span style={{ fontSize:13, fontWeight:800, color }}>{value.toFixed(2)}%</span>
      </div>
      <div style={{ height:6, background:"#e2e8f0", borderRadius:999, overflow:"hidden" }}>
        <div style={{ height:"100%", width:`${capped}%`, background:color, borderRadius:999, transition:"width 0.6s ease" }} />
      </div>
    </div>
  );
}

function MonthChip({ month, stats, onClick }) {
  const has = !!stats && isNum(stats.finalScore);
  const status = has ? getStatus(stats.finalScore) : null;
  return (
    <button
      onClick={stats ? onClick : undefined}
      disabled={!stats}
      title={stats ? `Open ${month} monthly scorecard` : "No data"}
      style={{
        padding:"8px 12px", borderRadius:10, textAlign:"center", flex:1, minWidth:90,
        background: has ? status.bg : "#f8fafc",
        border: has ? `1.5px solid ${status.border}` : "1.5px solid #e2e8f0",
        cursor: stats ? "pointer" : "default", fontFamily:"inherit",
      }}>
      <div style={{ fontSize:10, color: has ? status.color : "#94a3b8", fontWeight:700, marginBottom:4 }}>{month}</div>
      <div style={{ fontSize:18, fontWeight:900, color: has ? status.color : "#cbd5e1" }}>
        {has ? stats.finalScore.toFixed(2) : "—"}
      </div>
      <div style={{ fontSize:9, color:"#94a3b8", marginTop:2 }}>{sourceLabel(stats)}</div>
    </button>
  );
}

function SourceBadge({ isMonthly }) {
  return (
    <div style={{
      display:"inline-flex", alignItems:"center", gap:6,
      padding:"4px 12px", borderRadius:999, fontSize:11, fontWeight:700,
      background: isMonthly ? "#eff6ff" : "#f0fdf4",
      border: isMonthly ? "1.5px solid #bfdbfe" : "1.5px solid #bbf7d0",
      color: isMonthly ? "#1d4ed8" : "#15803d",
    }}>
      {isMonthly ? "📅 Monthly Entry" : "📆 Weekly Entries"}
    </div>
  );
}

function KpiCard({ s }) {
  return (
    <div style={card()}>
      <div style={sectionLabel("#0ea5e9")}><span>👥</span> Customer</div>
      <KpiBar label="Follow-Ups / RMO" value={s.rmoScore} />
      <KpiBar label="Verified Calls"   value={gradePct(s.bi1)} />
      <div style={{ borderTop:"1px solid #f1f5f9", margin:"14px 0" }} />
      <div style={sectionLabel("#d97706")}><span>💰</span> Financial</div>
      <KpiBar label="ROAS Performance" value={s.convScore} />
      <KpiBar label="RTS Compliance"   value={s.rtsScore} />
      <KpiBar label="Upsell Rate"       value={s.upsScore} />
      <KpiBar label="Delivery Success"  value={s.dsrScore} />
    </div>
  );
}

function BasisCard({ title, items }) {
  return (
    <div style={card()}>
      <div style={sectionLabel("#64748b")}>{title}</div>
      {items.map(({ icon, label, val }) => (
        <div key={label} style={{ display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 0", borderBottom:"1px solid #f1f5f9" }}>
          <span style={{ fontSize:12, color:"#64748b", display:"flex", alignItems:"center", gap:8 }}><span>{icon}</span>{label}</span>
          <span style={{ fontSize:13, fontWeight:800, color:"#1e293b" }}>{val}</span>
        </div>
      ))}
    </div>
  );
}

function KraBreakdownCard({ s }) {
  return (
    <div style={card()}>
      <div style={sectionLabel("#64748b")}>Category Scores</div>
      {[{ label:"Business Process", val:s.kraBP }, { label:"Customer", val:s.kraCust }, { label:"People Development", val:s.kraPlp }, { label:"Financial", val:s.kraFin }].map(({ label, val }) => {
        const pct = scalePct(val);
        return (
          <div key={label} style={{ marginBottom:12 }}>
            <div style={{ display:"flex", justifyContent:"space-between", marginBottom:5 }}>
              <span style={{ fontSize:12, color:"#475569" }}>{label}</span>
              <span style={{ fontSize:12, fontWeight:800, color:"#1e293b" }}>{pct !== null ? pct.toFixed(2)+"%" : "—"}</span>
            </div>
            <div style={{ height:7, background:"#e2e8f0", borderRadius:999, overflow:"hidden" }}>
              <div style={{ height:"100%", width:pct !== null ? `${Math.min(pct,100)}%` : "0%", background:"#2563eb", borderRadius:999, transition:"width 0.6s ease" }} />
            </div>
          </div>
        );
      })}
      <div style={{ marginTop:8, fontSize:10, color:"#64748b", lineHeight:1.5 }}>Category percentages are shown for comparison. The 90% passing standard applies to the overall result.</div>
      <div style={{ marginTop:12, padding:"10px 12px", background:"#f8fafc", borderRadius:8, border:"1px solid #e2e8f0", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <span style={{ fontSize:11, color:"#475569", fontWeight:700 }}>Overall KRA Score</span>
        <span style={{ fontSize:18, fontWeight:900, color:"#1e293b" }}>{fmtPct(scalePct(s.kraTotal))}</span>
      </div>
    </div>
  );
}

function BehavioralCard({ s }) {
  const overall = scalePct(s.biScore);
  return (
    <div style={{ ...card(), marginBottom:16 }}>
      <div style={sectionLabel("#8b5cf6")}>Behavioral Indicators</div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))", gap:10, marginBottom:14 }}>
        {[
          { label:"Attendance & Reliability",    val:s.bi1, icon:"🗓️" },
          { label:"Accountability & Compliance", val:s.bi2, icon:"📋" },
          { label:"Initiative & Adaptability",   val:s.bi3, icon:"💡" },
          { label:"Extreme Self-Care",           val:s.bi5, icon:"💚" },
        ].map(({ label, val, icon }) => {
          const pct = gradePct(val);
          const color = pct === null ? "#cbd5e1" : pct >= 80 ? "#16a34a" : pct >= 60 ? "#d97706" : "#dc2626";
          return (
            <div key={label} style={{ background:"#f8fafc", border:"1px solid #e2e8f0", borderRadius:12, padding:"14px 12px", textAlign:"center" }}>
              <div style={{ fontSize:22, marginBottom:6 }}>{icon}</div>
              <div style={{ fontSize:11, color:"#64748b", fontWeight:600, marginBottom:4, lineHeight:1.3 }}>{label}</div>
              <div style={{ fontSize:18, fontWeight:900, color }}>{pct !== null ? pct.toFixed(2)+"%" : "—"}</div>
            </div>
          );
        })}
      </div>
      <div style={{ padding:"10px 16px", background:"#f8fafc", borderRadius:8, border:"1px solid #e2e8f0", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <span style={{ fontSize:12, color:"#64748b", fontWeight:600 }}>Overall Behavioral Score</span>
        <span style={{ fontSize:20, fontWeight:900, color: overall >= 80 ? "#16a34a" : overall >= 60 ? "#d97706" : "#dc2626" }}>
          {fmtPct(overall)}
        </span>
      </div>
    </div>
  );
}

function InsightCard({ s, insight }) {
  const status = getStatus(s.finalScore);
  return (
    <div style={card()}>
      <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
        <div style={{ width:36, height:36, borderRadius:999, background:status.bg, border:`1px solid ${status.border}`, display:"flex", alignItems:"center", justifyContent:"center", fontSize:18 }}>•</div>
        <div style={{ fontSize:14, fontWeight:800, color:status.color }}>{!isNum(s.finalScore) ? "No monthly score" : s.finalScore >= 4.0 ? "Meets passing standard" : "Below passing standard"}</div>
      </div>
      <p style={{ fontSize:12, color:"#64748b", lineHeight:1.7, marginBottom:14 }}>{insight}</p>
      <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
        {[
          { icon:"⭐", label:"Strengths",     color:"#16a34a", text: autoStrengths(s) },
          { icon:"📈", label:"Opportunities", color:"#d97706", text: autoOpportunities(s) },
          { icon:"🎯", label:"Action Plan",   color:"#0ea5e9", text: autoActionPlan(s.finalScore) },
        ].map(({ icon, label, color, text }) => (
          <div key={label} style={{ display:"flex", gap:8, padding:"8px 10px", background:"#f8fafc", borderRadius:8 }}>
            <span style={{ fontSize:14 }}>{icon}</span>
            <div><span style={{ fontSize:11, fontWeight:700, color }}>{label}: </span><span style={{ fontSize:11, color:"#64748b" }}>{text}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GoalCards({ items }) {
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
      {items.map(({ icon, label, color, text }) => (
        <div key={label} style={{ ...card(), border:`1.5px solid ${color}33`, display:"flex", gap:12, alignItems:"flex-start", flex:1 }}>
          <div style={{ width:32, height:32, borderRadius:8, background:color+"18", display:"flex", alignItems:"center", justifyContent:"center", fontSize:16, flexShrink:0 }}>{icon}</div>
          <div>
            <div style={{ fontSize:10, fontWeight:800, color, letterSpacing:"0.12em", textTransform:"uppercase", marginBottom:4 }}>{label}</div>
            <p style={{ fontSize:12, color:"#64748b", lineHeight:1.5, margin:0 }}>{text}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function HeaderScoreBlock({ label, s, prefix = "" }) {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:18, flexWrap:"wrap", marginLeft:"auto" }}>
      <div>
        <div style={{ fontSize:10, color:"#64748b", fontWeight:800, letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:8 }}>{label}</div>
        <ScoreRing score={s.finalScore} />
      </div>
      <div style={{ display:"flex", gap:10, flexWrap:"wrap" }}>
        {[
          { label:`${prefix}KRA Score`,      value:fmtPct(scalePct(s.kraTotal)) },
          { label:`${prefix}Behavior Score`, value:fmtPct(scalePct(s.biScore)) },
        ].map(item => (
          <div key={item.label} style={{ minWidth:125, padding:"12px 14px", border:"1px solid #e2e8f0", borderRadius:10, background:"#f8fafc" }}>
            <div style={{ fontSize:10, color:"#64748b", fontWeight:700, marginBottom:5 }}>{item.label}</div>
            <div style={{ fontSize:20, color:"#1e293b", fontWeight:900 }}>{item.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Big "Overall %" card: KRA + Behavioral combined out of 100%, pass mark 90%.
function OverallPassCard({ s, title, months, byMonth }) {
  const pct = overallPct(s);
  const pass = isPassing(pct);
  const has = pct !== null;
  const color = !has ? "#64748b" : pass ? "#15803d" : "#b91c1c";
  const bg = !has ? "#f8fafc" : pass ? "#f0fdf4" : "#fef2f2";
  const bd = !has ? "#e2e8f0" : pass ? "#bbf7d0" : "#fecaca";
  const gap = has ? pct - PASSING_PCT : null;
  const k = scalePct(s.kraTotal), b = scalePct(s.biScore);

  return (
    <section style={{ ...card(), marginBottom:16, borderColor:bd, background:bg }}>
      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:16, flexWrap:"wrap" }}>
        <div>
          <div style={sectionLabel("#334155")}>{title}</div>
          <div style={{ display:"flex", alignItems:"baseline", gap:8 }}>
            <span style={{ fontSize:40, fontWeight:900, color, lineHeight:1 }}>{has ? pct.toFixed(2) : "—"}</span>
            <span style={{ fontSize:16, fontWeight:700, color:"#64748b" }}>/ 100%</span>
          </div>
          <div style={{ fontSize:12, color:"#64748b", marginTop:8 }}>
            KRA <strong style={{ color:"#1e293b" }}>{fmtPct(k)}</strong> × {KRA_WEIGHT*100}%
            {"  +  "}Behavior <strong style={{ color:"#1e293b" }}>{fmtPct(b)}</strong> × {BI_WEIGHT*100}%
          </div>
        </div>
        <div style={{ textAlign:"right" }}>
          <div style={{ display:"inline-block", padding:"7px 14px", borderRadius:999, background:"#fff", border:`1px solid ${color}`, color, fontSize:13, fontWeight:800 }}>
            {!has ? "NO DATA" : pass ? "PASSED" : "BELOW PASSING"}
          </div>
          <div style={{ fontSize:12, color:"#64748b", marginTop:8 }}>
            Passing standard: <strong>4.0/5 = 90%</strong>
            {has && <> · <strong style={{ color }}>{Math.abs(gap).toFixed(2)} percentage points {gap >= 0 ? "above" : "below"}</strong></>}
          </div>
        </div>
      </div>
      <div style={{ position:"relative", marginTop:16, marginBottom:18 }}>
        <div style={{ height:10, background:"#e2e8f0", borderRadius:999, overflow:"hidden" }}>
          <div style={{ height:"100%", width:`${has ? Math.min(pct,100) : 0}%`, background:color, borderRadius:999, transition:"width 0.6s ease" }} />
        </div>
        <div style={{ position:"absolute", top:-3, bottom:-3, left:`${PASSING_PCT}%`, width:2, background:"#1e293b" }} />
        <div style={{ position:"absolute", top:12, left:`${PASSING_PCT}%`, transform:"translateX(-50%)", fontSize:10, fontWeight:800, color:"#334155" }}>90% pass mark</div>
      </div>
      <div style={{ display:"flex", gap:8, flexWrap:"wrap", paddingTop:8, borderTop:"1px solid #e2e8f0", fontSize:11, color:"#475569" }}>
        <span><strong style={{ color:"#15803d" }}>Passing:</strong> 4.0/5 (90%) or higher</span>
        <span style={{ color:"#cbd5e1" }}>•</span>
        <span><strong style={{ color:"#b91c1c" }}>Below passing:</strong> under 4.0/5 (under 90%)</span>
      </div>
      {months && byMonth && (
        <div style={{ display:"flex", gap:8, marginTop:14, flexWrap:"wrap" }}>
          {months.map(m => {
            const p = overallPct(byMonth[m]);
            const ok = isPassing(p);
            return (
              <div key={m} style={{ flex:1, minWidth:90, textAlign:"center", padding:"8px 10px", borderRadius:8, background:"#fff", border:`1px solid ${p === null ? "#e2e8f0" : ok ? "#bbf7d0" : "#fecaca"}` }}>
                <div style={{ fontSize:10, fontWeight:700, color:"#64748b", textTransform:"uppercase" }}>{m.slice(0,3)}</div>
                <div style={{ fontSize:15, fontWeight:800, color:p === null ? "#cbd5e1" : ok ? "#15803d" : "#b91c1c" }}>{p === null ? "—" : p.toFixed(2)+"%"}</div>
                <div style={{ fontSize:9, fontWeight:700, color:p === null ? "#94a3b8" : ok ? "#15803d" : "#b91c1c" }}>{p === null ? "No data" : ok ? "Meets mark" : "Below mark"}</div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const headerStyle = {
  background:"#fff", border:"1px solid #e2e8f0", borderLeft:"5px solid #2563eb",
  borderRadius:12, padding:"20px 24px",
  marginBottom:16, display:"flex", alignItems:"center", gap:24, flexWrap:"wrap",
};

// ─── MONTHLY ONE-PAGE SCORECARD ───────────────────────────────────────────────
// Drawn on a fixed 1536 × 1024 (3:2) canvas and scaled to fit the screen, so the
// on-screen card, the saved PNG and every CSR's card all keep the same proportions.
export const CANVAS_W = 1536;
export const CANVAS_H = 1024;
const SIDEBAR_W = 400;

const SC = {
  navy:"#0f1f4b", ink:"#1e293b", muted:"#475569", faint:"#94a3b8", line:"#d9dee7",
  good:"#0f8a5f", goodBg:"#e4f5ef", goodBd:"#a7dcc8", goodChip:"#c8ecdf",
  bad:"#c0261c", badBg:"#fde6d2",
  warn:"#e07b00", warnBg:"#fdebd3",
  bar:"#1d4ed8", track:"#e5e9f0",
};
// Basis panel colours: value turns red when it misses its target, green otherwise.
const BASIS_TARGETS = {
  rtsMaxPct: 18,   // RTS %: under 18% green, 18% or more red
  dsrMinPct: 82,   // Delivery Success: 82% or more green, under 82% red
  rmoMinPct: 85,   // RMO Rate: 85% or more green, under 85% red
  escMin:    21,   // ESC Points: 21 or more green, under 21 red
  roasMin:   6.0,  // Conversion (ROAS): 6.0 or more green, under 6.0 red
  upsMinPct: 30,   // Upsell Rate: 30% or more green, under 30% red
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
    { name:"Verified Calls",   val: gradePct(s.bi1) },
    { name:"Follow-Ups / RMO", val: s.rmoScore },
    { name:"ROAS Performance", val: s.convScore },
    { name:"RTS Compliance",   val: s.rtsScore },
    { name:"Upsell Rate",      val: s.upsScore },
    { name:"Delivery Success", val: s.dsrScore },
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

function ScMark({ ok, size=26 }) {
  return (
    <span style={{ width:size, height:size, borderRadius:999, flexShrink:0, display:"inline-flex", alignItems:"center", justifyContent:"center",
      background: ok ? SC.goodChip : "#fbd9c9", color: ok ? SC.good : SC.bad, fontSize:size*0.62, fontWeight:900, lineHeight:1 }}>
      {ok ? "✓" : "✕"}
    </span>
  );
}

function ScWeek({ week, rec }) {
  const score = rec ? parseFloat(rec.final_score) : null;
  const has = isNum(score);
  const ok = has && score >= 4.0;
  return (
    <div style={{ flex:1, height:112, borderRadius:12, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:6,
      background: ok ? SC.goodBg : "transparent", border:`1.5px solid ${ok ? SC.goodBd : "transparent"}` }}>
      <div style={{ fontSize:21, fontWeight:800, color:SC.navy }}>{week.toUpperCase()}</div>
      <div style={{ fontSize:32, fontWeight:900, lineHeight:1, color: !has ? SC.faint : ok ? SC.good : SC.warn }}>
        {has ? score.toFixed(2) : "—"} / 5
      </div>
      <div style={{ display:"inline-flex", alignItems:"center", gap:6, padding:"4px 12px", borderRadius:999,
        background: !has ? "#eef1f5" : ok ? SC.goodChip : SC.badBg, fontSize:14, fontWeight:800, color:SC.navy }}>
        {has && <ScMark ok={ok} size={18} />}
        {!has ? "NO DATA" : ok ? "MEETS STANDARD" : "BELOW STANDARD"}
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

export function MonthlyScorecard({ csr, month, year, s, isMonthlySource }) {
  const pct = overallPct(s);
  const has = pct !== null;
  const pass = isPassing(pct);
  const gap = has ? pct - PASSING_PCT : null;
  const verdict = !has ? "NO DATA" : pass ? "PASSED" : "BELOW PASSING";
  const tone = !has ? { fg:SC.muted, bg:"#eef1f5" } : pass ? { fg:SC.good, bg:SC.goodBg } : { fg:SC.bad, bg:SC.badBg };
  const status = getStatus(s.finalScore);
  const { strengths, focus } = scorecardHighlights(s);
  const insight = autoMonthlyInsight(s.finalScore, s.weeksPresent, isMonthlySource);

  // Long names shrink so they always fit on one line.
  const nameSize = Math.max(30, Math.min(52, Math.floor(700 / (0.66 * Math.max(csr.length, 1)))));
  const bigPct = (v, base) => { const t = fmtPct(v); return { text:t, size: t.length > 6 ? base - 8 : base }; };
  const overallTxt = bigPct(pct, 60);
  const kraTxt = bigPct(scalePct(s.kraTotal), 50);
  const biTxt  = bigPct(scalePct(s.biScore), 50);

  const basisWord = isMonthlySource ? "Total" : "Avg";
  const rtsP = isNum(s.rtsRaw) ? s.rtsRaw * 100 : null;
  const dsrP = isNum(s.dsrRaw) ? s.dsrRaw * 100 : null;
  const rmoP = ratePct(s.rmoRaw);
  const upsP = ratePct(s.upsRaw);
  const B = BASIS_TARGETS;
  const basis = [
    { icon:"🚚", label:"RTS %",             val: fmtPct(rtsP),  warn: isNum(rtsP) && rtsP >= B.rtsMaxPct },
    { icon:"✅", label:"Delivery Success",  val: fmtPct(dsrP),  warn: isNum(dsrP) && dsrP < B.dsrMinPct },
    { icon:"📞", label:"Weekly RMO Rate",   val: fmtPct(rmoP),  warn: isNum(rmoP) && rmoP < B.rmoMinPct },
    { icon:"⭐", label:"ESC Points",        val: isNum(s.escPoints) ? s.escPoints.toFixed(1) : "—", warn: isNum(s.escPoints) && s.escPoints < B.escMin },
    { icon:"📈", label:"Conversion (ROAS)", val: isNum(s.convRoas) ? s.convRoas.toFixed(2) : "—",   warn: isNum(s.convRoas) && s.convRoas < B.roasMin },
    { icon:"🏷️", label:"Upsell Rate",       val: fmtPct(upsP),  warn: isNum(upsP) && upsP < B.upsMinPct },
    { icon:"📦", label:`${basisWord} Delivered`, val: fmtPeso(s.delivered), money:true },
    { icon:"↩️", label:`${basisWord} Returned`,  val: fmtPeso(s.returned),  money:true },
  ];
  const cats = [
    { label:"Business Process",   pct: scalePct(s.kraBP) },
    { label:"Customer",           pct: scalePct(s.kraCust) },
    { label:"People Development", pct: scalePct(s.kraPlp) },
    { label:"Financial",          pct: scalePct(s.kraFin) },
  ];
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
          <div style={{ fontSize:24, fontWeight:800, color:SC.navy }}>MONTHLY EMPLOYEE SCORECARD</div>
          <div style={{ fontSize:nameSize, fontWeight:900, color:SC.navy, lineHeight:1.08, ...ellipsis }}>{csr}</div>
          <div style={{ fontSize:24, fontWeight:600, color:SC.ink, marginTop:2 }}>{month.toUpperCase()} {year}</div>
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
            <div style={{ fontSize:22, fontWeight:800, lineHeight:1.2, color: !has ? SC.faint : pass ? SC.good : SC.bad }}>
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

        {/* Monthly average score row */}
        <div style={{ height:66, flexShrink:0, display:"flex", alignItems:"center", gap:28, borderBottom:rule }}>
          <div style={{ ...scLabel, width:340 }}>{isMonthlySource ? "Monthly Score" : "Monthly Average Score"}</div>
          <div style={{ width:2, height:36, background:SC.line }} />
          <div style={{ fontSize:46, fontWeight:900, color:SC.navy }}>{isNum(s.finalScore) ? s.finalScore.toFixed(2) : "—"} / 5</div>
          <span style={{ marginLeft:"auto", padding:"6px 16px", borderRadius:999, background:status.bg, border:`1.5px solid ${status.border}`, color:status.color, fontSize:17, fontWeight:800 }}>
            {status.label}
          </span>
        </div>

        {/* Weekly scores row */}
        <div style={{ height:134, flexShrink:0, display:"flex", alignItems:"center", gap:12, borderBottom:rule }}>
          <div style={{ ...scLabel, width:200, flexShrink:0, alignSelf:"flex-start", paddingTop:14 }}>Weekly Scores</div>
          {isMonthlySource || !s.byWeek ? (
            <div style={{ flex:1, height:104, borderRadius:12, background:"#eff4ff", border:"1.5px solid #bfd0fb", display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:6 }}>
              <div style={{ fontSize:24, fontWeight:800, color:SC.navy }}>📋 Full month entry · Weeks 1–4 combined</div>
              <div style={{ fontSize:16, color:SC.muted }}>Submitted via the Monthly Data Entry form, so there are no separate weekly scores.</div>
            </div>
          ) : WEEKS.map(w => <ScWeek key={w} week={w} rec={s.byWeek[w]} />)}
        </div>

        {/* Legend */}
        <div style={{ height:48, flexShrink:0, margin:"12px 0", display:"flex", alignItems:"center", border:`1.5px solid ${SC.navy}`, borderRadius:10, overflow:"hidden", fontSize:17, color:SC.ink }}>
          <div style={{ background:SC.navy, color:"#fff", fontWeight:800, fontSize:19, padding:"0 22px", height:"100%", display:"flex", alignItems:"center" }}>LEGEND</div>
          <div style={{ display:"flex", alignItems:"center", gap:10, padding:"0 20px", ...ellipsis }}>
            <ScMark ok /> <span><b>PASSING STANDARD:</b> 4.0/5 = {PASSING_PCT}% or higher</span>
          </div>
          <div style={{ width:1.5, height:26, background:SC.line }} />
          <div style={{ display:"flex", alignItems:"center", gap:10, padding:"0 20px", ...ellipsis }}>
            <ScMark ok={false} /> <span><b>BELOW PASSING:</b> below 4.0/5 or below {PASSING_PCT}%</span>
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
          <ScHighlights title="Priority Focus:" sub="Areas to improve next month." bg={SC.warnBg} color={SC.warn} items={focus} empty="No other KPIs to review." />
        </div>
      </main>

      {/* ── SIDEBAR ── */}
      <aside style={{ display:"flex", flexDirection:"column", gap:14, minWidth:0, minHeight:0 }}>
        <div style={{ border:"1.5px solid #c9d1de", borderRadius:16, padding:"10px 14px 4px" }}>
          <div style={{ background:SC.navy, color:"#fff", borderRadius:10, textAlign:"center", fontSize:25, fontWeight:800, padding:"11px 0", marginBottom:2 }}>
            MONTHLY {basisWord.toUpperCase()} BASIS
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
          <div style={{ fontSize:15, fontWeight:800, color:SC.navy, letterSpacing:"0.08em" }}>❝ MONTHLY INSIGHT</div>
          <p style={{ fontSize:15, lineHeight:1.45, color:SC.ink, margin:0 }}>{insight}</p>
          <p style={{ fontSize:15, lineHeight:1.45, color:SC.ink, margin:0 }}><b style={{ color:SC.navy }}>🎯 Action plan:</b> {autoActionPlan(s.finalScore)}</p>
          <div style={{ marginTop:"auto", fontSize:12, color:SC.faint }}>
            {isMonthlySource ? "Monthly entry" : `Weekly average · ${s.weeksPresent}/4 weeks`} · Generated {new Date().toLocaleDateString()}
          </div>
        </div>
      </aside>
    </div>
  );
}

// ─── QUARTERLY SCORECARD ──────────────────────────────────────────────────────
const TREND_ROWS = [
  { label:"Final Score",            get:s => s.finalScore,          f:v => fmt(v), score:true },
  { label:"KRA Score",              get:s => scalePct(s.kraTotal),  f:fmtPct, highlight:true },
  { label:"KRA Scale (/5)",         get:s => s.kraTotal,            f:v => fmt(v), score:true },
  { label:"Behavioral Score",       get:s => scalePct(s.biScore),   f:fmtPct, highlight:true },
  { label:"Behavioral Scale (/5)",  get:s => s.biScore,             f:v => fmt(v), score:true },
  { label:"Overall % (KRA + Behavioral)", get:s => overallPct(s),   f:fmtPct, highlight:true, pass:true },
  { label:"Follow-Ups / RMO",  get:s => s.rmoScore,            f:fmtPct },
  { label:"ROAS Performance",  get:s => s.convScore,           f:fmtPct },
  { label:"RTS Compliance",    get:s => s.rtsScore,            f:fmtPct },
  { label:"Upsell Rate",       get:s => s.upsScore,            f:fmtPct },
  { label:"Delivery Success",  get:s => s.dsrScore,            f:fmtPct },
  { label:"Delivered",         get:s => s.deliveredTotal,      f:fmtPeso, money:true },
  { label:"Returned",          get:s => s.returnedTotal,       f:fmtPeso, money:true },
];

function QuarterlyScorecard({ csr, label, shortLabel, isQuarter, q, onOpenMonth }) {
  const months = q.months;
  const total = months.length;
  const noun = isQuarter ? "quarter" : "period";
  const Noun = isQuarter ? "Quarter" : "Period";
  const insight = autoQuarterlyInsight(q.finalScore, q.monthsPresent, total, noun);
  const withData = months.filter(m => q.byMonth[m] && isNum(q.byMonth[m].finalScore));
  const trend = withData.length >= 2
    ? q.byMonth[withData[withData.length-1]].finalScore - q.byMonth[withData[0]].finalScore
    : null;

  const th = { fontSize:10, color:"#94a3b8", fontWeight:700, letterSpacing:"0.08em", textTransform:"uppercase", padding:"8px 10px", textAlign:"right", borderBottom:"1px solid #e2e8f0" };
  const td = { fontSize:12, padding:"8px 10px", textAlign:"right", borderBottom:"1px solid #f1f5f9", fontWeight:700 };

  return (
    <div className="print-area" style={{ maxWidth:1280, margin:"0 auto", padding:"22px 24px" }}>
      {/* ── HEADER ── */}
      <div style={headerStyle}>
        <div style={{ flex:1, minWidth:200 }}>
          <div style={{ fontSize:11, color:"#64748b", fontWeight:700, letterSpacing:"0.15em", textTransform:"uppercase", marginBottom:6 }}>
            {isQuarter ? "Quarterly" : "Period"} Scorecard · {label}
          </div>
          <div style={{ fontSize:28, fontWeight:900, color:"#1e293b", lineHeight:1.1, marginBottom:12 }}>{csr}</div>

          <div style={{ display:"flex", gap:8, marginBottom:12, flexWrap:"wrap" }}>
            {months.map(m => <MonthChip key={m} month={m} stats={q.byMonth[m]} onClick={() => onOpenMonth(m)} />)}
          </div>

          {trend !== null && (
            <div style={{ display:"inline-flex", alignItems:"center", gap:8, padding:"6px 14px", borderRadius:10, background:"#f8fafc", border:"1px solid #e2e8f0", marginBottom:14 }}>
              <span style={{ fontSize:13, fontWeight:800, color: trend >= 0 ? "#15803d" : "#b91c1c" }}>
                {trend >= 0 ? "▲" : "▼"} {Math.abs(trend).toFixed(2)}
              </span>
              <span style={{ fontSize:12, color:"#475569" }}>
                {withData[0].slice(0,3)} → {withData[withData.length-1].slice(0,3)}
              </span>
            </div>
          )}

          <div style={{ background:"#f8fafc", border:"1px solid #e2e8f0", borderRadius:10, padding:"12px 16px", maxWidth:380 }}>
            <div style={{ fontSize:10, color:"#64748b", fontWeight:700, letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:6 }}>❝ {isQuarter ? "Quarterly" : "Period"} Insight</div>
            <p style={{ fontSize:12, color:"#475569", lineHeight:1.6, margin:0 }}>{insight}</p>
          </div>
        </div>
        <HeaderScoreBlock label={`${Noun} Avg Score`} s={q} prefix="Avg " />
      </div>

      <OverallPassCard s={q} title={`Overall Percentage · ${label}`} months={months} byMonth={q.byMonth} />

      {/* ── KRA & BEHAVIORAL AVERAGE ── */}
      <div style={{ ...card(), marginBottom:16 }}>
        <div style={sectionLabel("#6366f1")}>KRA &amp; Behavioral Average · {label}</div>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 }}>
          {[
            { name:"Average KRA Score",        val:q.kraTotal, key:"kraTotal", color:"#6366f1" },
            { name:"Average Behavioral Score", val:q.biScore,  key:"biScore",  color:"#8b5cf6" },
          ].map(({ name, val, key, color }) => {
            const pct = scalePct(val);
            const pctColor = pct === null ? "#cbd5e1" : pct >= 80 ? "#16a34a" : pct >= 60 ? "#d97706" : "#dc2626";
            const used = months.filter(m => q.byMonth[m] && isNum(q.byMonth[m][key]));
            return (
              <div key={key} style={{ background:"#f8fafc", border:`1.5px solid ${color}40`, borderRadius:12, padding:"14px 16px" }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
                  <span style={{ fontSize:12, fontWeight:700, color:"#475569" }}>{name}</span>
                  <span style={{ fontSize:24, fontWeight:900, color:pctColor }}>{fmtPct(pct)}</span>
                </div>
                <div style={{ fontSize:12, color:"#64748b", marginTop:2 }}>
                  Scale: <strong style={{ color:"#1e293b" }}>{fmt(val)}</strong> / 5.00 · based on {used.length} of {total} month{total > 1 ? "s" : ""}
                </div>
                <div style={{ display:"flex", gap:6, marginTop:10, flexWrap:"wrap" }}>
                  {months.map(m => {
                    const v = q.byMonth[m] ? q.byMonth[m][key] : null;
                    return (
                      <span key={m} style={{ fontSize:11, padding:"3px 8px", borderRadius:999, background:"#fff", border:"1px solid #e2e8f0", color: isNum(v) ? "#334155" : "#cbd5e1", fontWeight:600 }}>
                        {m.slice(0,3)}: {isNum(v) ? fmtPct(scalePct(v)) : "—"}
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── MAIN GRID ── */}
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12, marginBottom:12 }}>
        <KpiCard s={q} />
        <BasisCard title={`${Noun} Basis`} items={[
          { icon:"🚚", label:"Avg RTS %",            val: isNum(q.rtsRaw) ? (q.rtsRaw*100).toFixed(2)+"%" : "—" },
          { icon:"✅", label:"Avg Delivery Success", val: isNum(q.dsrRaw) ? (q.dsrRaw*100).toFixed(2)+"%" : "—" },
          { icon:"📞", label:"Avg RMO Rate",         val: isNum(q.rmoRaw) ? ratePct(q.rmoRaw).toFixed(2)+"%" : "—" },
          { icon:"⭐", label:"Avg ESC Points",       val: isNum(q.escPoints) ? q.escPoints.toFixed(1) : "—" },
          { icon:"📈", label:"Avg Conversion (ROAS)",val: isNum(q.convRoas) ? q.convRoas.toFixed(2) : "—" },
          { icon:"🏷", label:"Avg Upsell Rate",      val: isNum(q.upsRaw) ? ratePct(q.upsRaw).toFixed(2)+"%" : "—" },
          { icon:"📦", label:"Total Delivered",      val: fmtPeso(q.deliveredTotal) },
          { icon:"↩",  label:"Total Returned",       val: fmtPeso(q.returnedTotal) },
        ]} />
        <KraBreakdownCard s={q} />
      </div>

      <BehavioralCard s={q} />

      {/* ── MONTH-BY-MONTH ── */}
      <div style={{ ...card(), marginBottom:16, overflowX:"auto" }}>
        <div style={sectionLabel("#64748b")}>Month-by-Month Breakdown</div>
        <table style={{ width:"100%", borderCollapse:"collapse", minWidth: Math.max(560, 160 + (total + 1) * 72) }}>
          <thead>
            <tr>
              <th style={{ ...th, textAlign:"left" }}>Metric</th>
              {months.map(m => <th key={m} style={th}>{total > 4 ? m.slice(0,3) : m}</th>)}
              <th style={{ ...th, color:"#6366f1" }}>{shortLabel} Average</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ ...td, textAlign:"left", color:"#64748b", fontWeight:600 }}>Data Source</td>
              {months.map(m => <td key={m} style={{ ...td, color:"#94a3b8", fontWeight:500, fontSize:11 }}>{sourceLabel(q.byMonth[m])}</td>)}
              <td style={{ ...td, color:"#94a3b8", fontWeight:500, fontSize:11 }}>{q.monthsPresent}/{total} months</td>
            </tr>
            {TREND_ROWS.map(row => {
              const colorFor = (s) => {
                if (!s) return "#cbd5e1";
                const v = row.get(s);
                if (!isNum(v)) return "#cbd5e1";
                if (row.score) return getStatus(v).color;
                if (row.money) return "#334155";
                if (row.pass) return isPassing(v) ? "#16a34a" : "#dc2626";
                return v >= 80 ? "#16a34a" : v >= 64 ? "#d97706" : "#dc2626";
              };
              const rowBg = row.highlight ? { background:"#eef2ff" } : {};
              return (
                <tr key={row.label} style={rowBg}>
                  <td style={{ ...td, textAlign:"left", color:"#475569", fontWeight: row.highlight ? 800 : 600 }}>
                    {row.money ? `${row.label} (₱)` : row.label}
                  </td>
                  {months.map(m => {
                    const s = q.byMonth[m];
                    return <td key={m} style={{ ...td, color: colorFor(s) }}>{s ? row.f(row.get(s)) : "—"}</td>;
                  })}
                  <td style={{ ...td, color: colorFor(q), background: row.highlight ? "#e0e7ff" : "#f8fafc", fontWeight: 900 }}>
                    {row.f(row.get(q))}{row.money && isNum(row.get(q)) ? <span style={{ fontSize:9, color:"#94a3b8", fontWeight:600 }}> total</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div style={{ fontSize:11, color:"#94a3b8", marginTop:10 }}>
          {Noun} values are the average of months with data; Delivered/Returned are {noun} totals.
        </div>
      </div>

      {/* ── INSIGHTS ── */}
      <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:16, marginBottom:16 }}>
        <InsightCard s={q} insight={insight} />
        <GoalCards items={[
          { icon:"🎯", label:"FOCUS", color:"#6366f1",
            text: `${q.monthsPresent < total ? "Complete missing months' data entry, then focus on " : "Focus on "}the lowest KPI and use its defined target for next ${noun}.` },
          { icon:"🏁", label:"GOAL", color:"#16a34a",
            text: q.finalScore >= 4.5 ? "Maintain Outstanding and mentor teammates." : q.finalScore >= 4.0 ? `Break into the Outstanding tier next ${noun}.` : q.finalScore >= 3.5 ? `Achieve Good Performance tier next ${noun}.` : "Reach the Needs Monitoring tier through coaching." },
          { icon:"🏅", label:"COMMITMENT", color:"#d97706", text:"Discipline today, excellence every day." },
        ]} />
      </div>

      {/* ── FOOTER ── */}
      <div style={{ display:"flex", justifyContent:"space-between", padding:"12px 0", borderTop:"1px solid #e2e8f0", fontSize:11, color:"#94a3b8" }}>
        <span>{isQuarter ? "Quarterly" : "Period"} Performance Dashboard · Generated {new Date().toLocaleDateString()}</span>
        <span>{csr} · {label} · {q.monthsPresent}/{total} months</span>
      </div>
    </div>
  );
}

// ─── MAIN ─────────────────────────────────────────────────────────────────────
export default function MonthlyDashboard({ user }) {
  const [csrNames, setCsrNames]           = useState(DEFAULT_CSR_NAMES);
  const [selectedCSR, setSelectedCSR]     = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [weeklyRecords, setWeeklyRecords] = useState([]);
  const [monthlyRecord, setMonthlyRecord] = useState(null);
  const [loading, setLoading]             = useState(false);
  const [error, setError]                 = useState(null);

  // ── VIEW MODE / QUARTERLY STATE ──
  const [viewMode, setViewMode]               = useState("monthly"); // "monthly" | "quarterly"
  const [selectedQuarter, setSelectedQuarter] = useState(currentQuarter());
  const [periodType, setPeriodType]           = useState("quarter"); // "quarter" | "range"
  const [rangeFrom, setRangeFrom]             = useState(() => (new Date().getMonth() + 10) % 12); // 2 months back
  const [rangeTo, setRangeTo]                 = useState(() => new Date().getMonth());
  const [quarterly, setQuarterly]             = useState(null);
  const [qLoading, setQLoading]               = useState(false);
  const [qError, setQError]                   = useState(null);
  const [exporting, setExporting]             = useState(false);

  // ── EDIT MODE STATE ──
  const [editMode, setEditMode]             = useState(false);
  const [editWeekTarget, setEditWeekTarget] = useState(null); // null = editing the full-month entry

  useEffect(() => {
    let cancelled = false;

    const loadCSRNames = async () => {
      const [weeklyResult, monthlyResult] = await Promise.all([
        supabase
          .from("performance_entries")
          .select("csr_name")
          .not("csr_name", "is", null),
        supabase
          .from("monthly_performance_entries")
          .select("csr_name")
          .not("csr_name", "is", null),
      ]);

      if (weeklyResult.error && monthlyResult.error) {
        console.error("Unable to load CSR names:", weeklyResult.error, monthlyResult.error);
        return;
      }

      const dbNames = [
        ...(weeklyResult.data ?? []),
        ...(monthlyResult.data ?? []),
      ]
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

  const fetchRecords = useCallback(async () => {
    if (!selectedCSR || !selectedMonth) return;
    setLoading(true); setError(null);
    setWeeklyRecords([]); setMonthlyRecord(null);

    const { data: weekly, error: wErr } = await supabase
      .from("performance_entries")
      .select("*")
      .eq("csr_name", selectedCSR)
      .eq("month", selectedMonth)
      .order("created_at", { ascending: true });

    const { data: monthly, error: mErr } = await supabase
      .from("monthly_performance_entries")
      .select("*")
      .eq("csr_name", selectedCSR)
      .eq("month", selectedMonth)
      .eq("status", "submitted")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (wErr && mErr) setError(wErr.message);
    else {
      setWeeklyRecords(weekly || []);
      setMonthlyRecord(monthly || null);
    }
    setLoading(false);
  }, [selectedCSR, selectedMonth]);

  useEffect(() => { fetchRecords(); }, [fetchRecords]);

  // ── Selected period (a quarter or a custom month range) ──
  const isQuarterPeriod = periodType === "quarter";
  const periodMonths = useMemo(
    () => isQuarterPeriod ? QUARTERS[selectedQuarter] : monthsBetween(rangeFrom, rangeTo),
    [isQuarterPeriod, selectedQuarter, rangeFrom, rangeTo]
  );
  const periodKey   = periodMonths.join(",");
  const periodShort = isQuarterPeriod ? selectedQuarter : rangeShort(periodMonths);
  const periodLabel = isQuarterPeriod
    ? `${selectedQuarter} (${quarterRange(selectedQuarter)})`
    : `${rangeShort(periodMonths)} (${periodMonths.length} month${periodMonths.length > 1 ? "s" : ""})`;

  // ── Period fetch: all months in two queries ──
  const fetchQuarter = useCallback(async () => {
    if (viewMode !== "quarterly" || !selectedCSR || !periodKey) return;
    const months = periodKey.split(",");
    setQLoading(true); setQError(null); setQuarterly(null);

    const [w, m] = await Promise.all([
      supabase.from("performance_entries").select("*")
        .eq("csr_name", selectedCSR).in("month", months)
        .order("created_at", { ascending: true }),
      supabase.from("monthly_performance_entries").select("*")
        .eq("csr_name", selectedCSR).in("month", months)
        .eq("status", "submitted")
        .order("created_at", { ascending: false }),
    ]);

    if (w.error && m.error) setQError(w.error.message);
    else setQuarterly(buildQuarter(w.data || [], m.data || [], months));
    setQLoading(false);
  }, [viewMode, selectedCSR, periodKey]);

  useEffect(() => { fetchQuarter(); }, [fetchQuarter]);

  // Reset any open edit form if the selection or view changes
  useEffect(() => { setEditMode(false); setEditWeekTarget(null); }, [selectedCSR, selectedMonth, viewMode]);

  const monthly = useMemo(() => computeMonthStats(weeklyRecords, monthlyRecord), [weeklyRecords, monthlyRecord]);
  const isMonthlySource = !!monthly?.isMonthlySource;
  const hasAnyData = !!monthly;

  // Year shown on the scorecard: from the record if it has one, otherwise the most
  // recent year in which the selected month has already started.
  const scorecardYear = useMemo(() => {
    const rec = monthlyRecord || weeklyRecords[0];
    if (rec && rec.year) return rec.year;
    const now = new Date();
    const mi = MONTHS.indexOf(selectedMonth);
    return mi > now.getMonth() ? now.getFullYear() - 1 : now.getFullYear();
  }, [monthlyRecord, weeklyRecords, selectedMonth]);

  // ── Exports ──
  const exportCsrCSV = () => {
    if (!quarterly) return;
    const months = quarterly.months;
    const rows = [
      [isQuarterPeriod ? "Quarterly Performance Report" : "Period Performance Report"],
      ["CSR", selectedCSR],
      [isQuarterPeriod ? "Quarter" : "Period", `${periodShort} (${months.join(", ")})`],
      ["Months with data", `${quarterly.monthsPresent}/${months.length}`],
      ["Generated", new Date().toLocaleString()],
      [],
      ["Metric", periodShort, ...months],
      ["Data Source", `${quarterly.monthsPresent}/${months.length} months`, ...months.map(m => sourceLabel(quarterly.byMonth[m]))],
      ...EXPORT_METRICS.map(mt => [mt.label, metricCell(mt, quarterly), ...months.map(m => metricCell(mt, quarterly.byMonth[m]))]),
      [],
      ["Insight", autoQuarterlyInsight(quarterly.finalScore, quarterly.monthsPresent, months.length, isQuarterPeriod ? "quarter" : "period")],
      ["Strengths", autoStrengths(quarterly)],
      ["Opportunities", autoOpportunities(quarterly)],
      ["Action Plan", autoActionPlan(quarterly.finalScore)],
    ];
    downloadCSV(`${safeName(selectedCSR)}_${safeName(periodShort)}_${isQuarterPeriod ? "Quarterly" : "Period"}.csv`, rows);
  };

  const [savingImage, setSavingImage] = useState(false);
  const saveScorecardImage = async () => {
    const name = viewMode === "quarterly"
      ? `${safeName(selectedCSR)}_${safeName(periodShort)}_Scorecard.png`
      : `${safeName(selectedCSR)}_${selectedMonth}_${scorecardYear}_Scorecard.png`;
    setSavingImage(true);
    try {
      await saveElementAsImage(document.querySelector(".print-area"), name);
    } catch (e) {
      alert("Could not save image: " + (e?.message || e));
    } finally {
      setSavingImage(false);
    }
  };

  const exportTeamCSV = async () => {
    const months = periodMonths;
    setExporting(true);
    try {
      const [w, m] = await Promise.all([
        supabase.from("performance_entries").select("*").in("month", months),
        supabase.from("monthly_performance_entries").select("*")
          .in("month", months).eq("status", "submitted"),
      ]);
      if (w.error && m.error) throw w.error;

      const weekly = w.data || [], monthlyRows = m.data || [];
      const norm = (n) => (typeof n === "string" ? n.trim() : "");
      const names = Array.from(new Set([...weekly, ...monthlyRows].map(r => norm(r.csr_name)).filter(Boolean)))
        .sort((a, b) => a.localeCompare(b));

      const header = ["CSR", "Months with data", ...months.map(mo => `${mo} Final Score`), ...EXPORT_METRICS.map(mt => `${periodShort} ${mt.label}`)];
      const finalIdx = 2 + months.length; // column of the period Final Score
      const rows = names.map(name => {
        const q = buildQuarter(
          weekly.filter(r => norm(r.csr_name) === name),
          monthlyRows.filter(r => norm(r.csr_name) === name),
          months,
        );
        if (!q) return null;
        return [
          name,
          `${q.monthsPresent}/${months.length}`,
          ...months.map(mo => q.byMonth[mo] ? r2(q.byMonth[mo].finalScore) : ""),
          ...EXPORT_METRICS.map(mt => metricCell(mt, q)),
        ];
      }).filter(Boolean)
        .sort((a, b) => (Number(b[finalIdx]) || 0) - (Number(a[finalIdx]) || 0)); // rank by period final score

      if (!rows.length) { alert(`No data found for ${periodLabel}.`); return; }
      downloadCSV(`Team_${safeName(periodShort)}_${isQuarterPeriod ? "Quarterly" : "Period"}.csv`, [header, ...rows]);
    } catch (e) {
      alert("Export failed: " + (e?.message || e));
    } finally {
      setExporting(false);
    }
  };

  // ── Styles ──
  const iStyle = {
    background:"#fff", border:"1.5px solid #e2e8f0", borderRadius:8,
    color:"#1e293b", padding:"8px 12px", fontSize:13, outline:"none",
    fontFamily:"inherit", boxShadow:"0 1px 3px rgba(0,0,0,0.06)",
  };

  const canEdit = isEntryEditor(user);

  const editBtnStyle = {
    background:"#c9a84c", border:"none", borderRadius:8, color:"#12101f",
    padding:"6px 14px", fontSize:12, fontWeight:800, cursor:"pointer",
    fontFamily:"inherit", whiteSpace:"nowrap",
  };
  const weekEditBtnStyle = {
    fontSize:11, padding:"4px 10px", borderRadius:6, border:"1px solid #bfdbfe",
    background:"#eff6ff", color:"#1d4ed8", cursor:"pointer", fontWeight:700, fontFamily:"inherit",
  };
  const exportBtnStyle = (primary) => ({
    background: primary ? "#1e3a8a" : "#fff",
    color: primary ? "#fff" : "#1e3a8a",
    border: "1.5px solid #1e3a8a", borderRadius:8,
    padding:"6px 12px", fontSize:12, fontWeight:700, cursor:"pointer",
    fontFamily:"inherit", whiteSpace:"nowrap",
  });
  const toggleBtn = (active) => ({
    padding:"6px 14px", fontSize:12, fontWeight:700, border:"none", cursor:"pointer",
    fontFamily:"inherit", background: active ? "#1e3a8a" : "transparent",
    color: active ? "#fff" : "#475569", borderRadius:6,
  });

  const isQuarterly = viewMode === "quarterly";

  return (
    <div style={{ minHeight:"100vh", background:"#f6f7fb", fontFamily:"'Inter','DM Sans',system-ui,sans-serif", color:"#1e293b", padding:"0 0 64px" }}>
      <style>{PRINT_CSS}</style>

      {/* ── Top Bar ── */}
      <div className="no-print" style={{ background:"#fff", borderBottom:"1px solid #e2e8f0", padding:"14px 32px", display:"flex", gap:12, alignItems:"center", flexWrap:"wrap", position:"sticky", top:0, zIndex:50, boxShadow:"0 1px 6px rgba(0,0,0,0.06)" }}>
        <span style={{ fontSize:16, fontWeight:800, color:"#1e293b", marginRight:4 }}>
          {isQuarterly
            ? (isQuarterPeriod ? "📊 Quarterly Performance Dashboard" : "📊 Period Performance Dashboard")
            : "📅 Monthly Performance Dashboard"}
        </span>

        <div style={{ display:"inline-flex", padding:3, background:"#f1f5f9", borderRadius:8, border:"1px solid #e2e8f0" }}>
          <button style={toggleBtn(!isQuarterly)} onClick={() => setViewMode("monthly")}>Monthly</button>
          <button style={toggleBtn(isQuarterly)} onClick={() => setViewMode("quarterly")}>Quarterly / Range</button>
        </div>

        <select value={selectedCSR} onChange={e => setSelectedCSR(e.target.value)} style={{ ...iStyle, minWidth:220 }}>
          <option value="">Select CSR…</option>
          {csrNames.map(n => <option key={n} value={n}>{n}</option>)}
        </select>

        {isQuarterly ? (
          <>
            <div style={{ display:"inline-flex", padding:3, background:"#f1f5f9", borderRadius:8, border:"1px solid #e2e8f0" }}>
              <button style={toggleBtn(isQuarterPeriod)} onClick={() => setPeriodType("quarter")}>Quarter</button>
              <button style={toggleBtn(!isQuarterPeriod)} onClick={() => setPeriodType("range")}>Month Range</button>
            </div>
            {isQuarterPeriod ? (
              <select value={selectedQuarter} onChange={e => setSelectedQuarter(e.target.value)} style={{ ...iStyle, minWidth:160 }}>
                {Object.keys(QUARTERS).map(q => <option key={q} value={q}>{q} ({quarterRange(q)})</option>)}
              </select>
            ) : (
              <div style={{ display:"inline-flex", alignItems:"center", gap:6 }}>
                <select value={rangeFrom} onChange={e => setRangeFrom(Number(e.target.value))} style={{ ...iStyle, minWidth:130 }}>
                  {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                </select>
                <span style={{ fontSize:12, color:"#64748b", fontWeight:600 }}>to</span>
                <select value={rangeTo} onChange={e => setRangeTo(Number(e.target.value))} style={{ ...iStyle, minWidth:130 }}>
                  {MONTHS.map((m, i) => <option key={m} value={i}>{m}</option>)}
                </select>
                <span style={{ fontSize:11, color:"#94a3b8" }}>
                  {periodMonths.length} month{periodMonths.length > 1 ? "s" : ""}{rangeFrom > rangeTo ? " · crosses year-end" : ""}
                </span>
              </div>
            )}
          </>
        ) : (
          <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)} style={{ ...iStyle, minWidth:140 }}>
            <option value="">Select month…</option>
            {MONTHS.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        )}

        {/* Monthly right-side controls */}
        {!isQuarterly && monthly && !editMode && (
          <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:10 }}>
            <SourceBadge isMonthly={isMonthlySource} />
            <span style={{ fontSize:11, color:"#64748b" }}>
              {isMonthlySource
                ? `Full month entry · ${selectedMonth}`
                : `${monthly.weeksPresent} week${monthly.weeksPresent !== 1 ? "s" : ""} of data · ${selectedMonth}`}
            </span>
            {canEdit && isMonthlySource && (
              <button onClick={() => { setEditWeekTarget(null); setEditMode(true); }} style={editBtnStyle}>
                ✏️ Edit Monthly Entry
              </button>
            )}
            <button style={exportBtnStyle(false)} onClick={saveScorecardImage} disabled={savingImage}>{savingImage ? "⏳ Saving…" : "🖼️ Save as Image"}</button>
          </div>
        )}

        {/* Quarterly right-side controls */}
        {isQuarterly && (
          <div style={{ marginLeft:"auto", display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
            {quarterly && !qLoading && (
              <>
                <span style={{ fontSize:11, color:"#64748b" }}>{quarterly.monthsPresent}/{quarterly.months.length} months of data</span>
                <button style={exportBtnStyle(true)} onClick={exportCsrCSV}>⬇️ Export CSV</button>
                <button style={exportBtnStyle(false)} onClick={saveScorecardImage} disabled={savingImage}>{savingImage ? "⏳ Saving…" : "🖼️ Save as Image"}</button>
              </>
            )}
            {canEdit && (
              <button style={exportBtnStyle(false)} onClick={exportTeamCSV} disabled={exporting}>
                {exporting ? "⏳ Exporting…" : `👥 Export Team ${periodShort}`}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Empty state ── */}
      {!selectedCSR && (
        <div style={{ textAlign:"center", paddingTop:80 }}>
          <div style={{ fontSize:48, marginBottom:16 }}>{isQuarterly ? "📊" : "📅"}</div>
          <p style={{ color:"#64748b", fontSize:16, fontWeight:600 }}>
            {isQuarterly ? "Select a CSR and a quarter or month range to view their scorecard." : "Select a CSR and month to view their monthly scorecard."}
          </p>
        </div>
      )}

      {/* ════════════════ QUARTERLY VIEW ════════════════ */}
      {isQuarterly && selectedCSR && (
        <>
          {qLoading && <div style={{ textAlign:"center", paddingTop:80 }}><p style={{ color:"#64748b" }}>⏳ Loading quarterly data…</p></div>}
          {qError && !qLoading && <div style={{ textAlign:"center", paddingTop:80 }}><p style={{ color:"#ef4444", fontWeight:600 }}>{qError}</p></div>}
          {!qLoading && !qError && !quarterly && (
            <div style={{ textAlign:"center", paddingTop:80 }}>
              <div style={{ fontSize:40, marginBottom:12 }}>😕</div>
              <p style={{ color:"#ef4444", fontWeight:600 }}>No data found for {selectedCSR} in {periodLabel}.</p>
              <p style={{ color:"#94a3b8", fontSize:13, marginTop:8 }}>Enter data using the Data Entry or Monthly Entry tab.</p>
            </div>
          )}
          {!qLoading && quarterly && (
            <QuarterlyScorecard
              csr={selectedCSR}
              label={periodLabel}
              shortLabel={periodShort}
              isQuarter={isQuarterPeriod}
              q={quarterly}
              onOpenMonth={(m) => { setSelectedMonth(m); setViewMode("monthly"); }}
            />
          )}
        </>
      )}

      {/* ════════════════ MONTHLY VIEW ════════════════ */}
      {!isQuarterly && (
        <>
          {loading && <div style={{ textAlign:"center", paddingTop:80 }}><p style={{ color:"#64748b" }}>⏳ Loading monthly data…</p></div>}
          {error && !loading && <div style={{ textAlign:"center", paddingTop:80 }}><p style={{ color:"#ef4444", fontWeight:600 }}>{error}</p></div>}
          {!loading && !error && selectedCSR && selectedMonth && !hasAnyData && (
            <div style={{ textAlign:"center", paddingTop:80 }}>
              <div style={{ fontSize:40, marginBottom:12 }}>😕</div>
              <p style={{ color:"#ef4444", fontWeight:600 }}>No data found for {selectedCSR} in {selectedMonth}.</p>
              <p style={{ color:"#94a3b8", fontSize:13, marginTop:8 }}>Enter data using the Data Entry or Monthly Entry tab.</p>
            </div>
          )}

          {/* ── EDIT MODE ── */}
          {editMode && monthly && (
            <div style={{ maxWidth:1100, margin:"0 auto", padding:"20px 24px" }}>
              {editWeekTarget ? (
                <DataEntryForm
                  user={user}
                  editEntry={{ csr_name: selectedCSR, month: selectedMonth, week: editWeekTarget }}
                  onSaved={() => { setEditMode(false); setEditWeekTarget(null); fetchRecords(); }}
                  onCancel={() => { setEditMode(false); setEditWeekTarget(null); }}
                />
              ) : (
                <MonthlyDataEntryForm
                  user={user}
                  editEntry={{ csr_name: selectedCSR, month: selectedMonth }}
                  onSaved={() => { setEditMode(false); fetchRecords(); }}
                  onCancel={() => setEditMode(false)}
                />
              )}
            </div>
          )}

          {/* ── ONE-PAGE SCORECARD (fixed 3:2 proportion) ── */}
          {!editMode && monthly && !loading && (
            <div style={{ padding:"22px 24px" }}>
              {!isMonthlySource && monthly.byWeek && canEdit && (
                <div className="no-print" style={{ maxWidth:CANVAS_W, margin:"0 auto 10px", display:"flex", gap:6, alignItems:"center", flexWrap:"wrap" }}>
                  <span style={{ fontSize:12, color:"#64748b", fontWeight:600, marginRight:4 }}>Edit weekly entries:</span>
                  {WEEKS.filter(w => monthly.byWeek[w]).map(w => (
                    <button key={w} onClick={() => { setEditWeekTarget(w); setEditMode(true); }} style={weekEditBtnStyle}>
                      ✏️ {w}
                    </button>
                  ))}
                </div>
              )}
              <ScaledCanvas>
                <MonthlyScorecard
                  csr={selectedCSR}
                  month={selectedMonth}
                  year={scorecardYear}
                  s={monthly}
                  isMonthlySource={isMonthlySource}
                />
              </ScaledCanvas>
            </div>
          )}
        </>
      )}
    </div>
  );
}
