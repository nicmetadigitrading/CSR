// Shared CSR roster: who is active / inactive.
// Inactive CSRs keep all their records; they're just hidden from dropdowns,
// rankings and coaching. Needs csr_roster_active.sql to have been run once.
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { supabase } from "./supabaseClient";

// Used only if the csr_roster table is empty or unreachable.
export const FALLBACK_CSR_NAMES = [
  "ALPHE BALAKID","CEDRIC JOSH DENIEGA","CHYNNA TORNO","ERVIN ESCARDA",
  "FRANZGIAN CASTOR","JERALD BYRON CEPE","KATE VALEIZZE HOPE PEDARSE",
  "KENNETH ELBANBUENA","LANCE BORLADO","PRINCESS ALEYAH BORLADO",
  "RACHEL HATE","RAINE CHAVEZ","RAZEL HILA","RHEA MAE TUGADO",
  "ROXANNE SOLIS","VENICE CUATON","YANO HITOSIS","ANGELO PROVIDO",
];

const clean = (s) => (typeof s === "string" ? s.trim() : "");
export const nameKey = (s) => clean(s).toLowerCase();

const MIGRATION_HINT = "Run csr_roster_active.sql in Supabase (SQL Editor) first.";

// Reads the roster. Falls back gracefully if the `active` column hasn't been added yet.
export async function fetchRoster() {
  let needsMigration = false;
  let { data, error } = await supabase
    .from("csr_roster")
    .select("csr_name, team, active, deactivated_at, deactivated_by")
    .order("csr_name");
  if (error) {
    needsMigration = true;
    ({ data, error } = await supabase.from("csr_roster").select("csr_name, team").order("csr_name"));
  }
  const rows = (!error && data ? data : [])
    .filter(r => clean(r.csr_name))
    .map(r => ({ ...r, csr_name: clean(r.csr_name), active: r.active !== false }));
  return { rows, needsMigration, error };
}

export function useCsrRoster() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fromDb, setFromDb] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    const res = await fetchRoster();
    if (res.rows.length) { setRows(res.rows); setFromDb(true); }
    else { setRows(FALLBACK_CSR_NAMES.map(n => ({ csr_name: n, team: null, active: true }))); setFromDb(false); }
    setNeedsMigration(res.needsMigration);
    loadedOnce.current = true;
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const derived = useMemo(() => {
    const inactiveKeys = new Set(rows.filter(r => !r.active).map(r => nameKey(r.csr_name)));
    return {
      allNames:      rows.map(r => r.csr_name),
      activeNames:   rows.filter(r => r.active).map(r => r.csr_name),
      inactiveNames: rows.filter(r => !r.active).map(r => r.csr_name),
      isInactive:    (name) => inactiveKeys.has(nameKey(name)),
    };
  }, [rows]);

  return { roster: rows, loading, fromDb, needsMigration, refresh, ...derived };
}

// ── Actions ───────────────────────────────────────────────────────────────────
// Supabase returns no error when a row-level-security rule silently blocks a
// change, so each action asks for the changed rows back and checks for them.

export async function setCsrActive(name, active, userEmail) {
  const { data, error } = await supabase
    .from("csr_roster")
    .update({
      active,
      deactivated_at: active ? null : new Date().toISOString(),
      deactivated_by: active ? null : (userEmail || "unknown"),
    })
    .eq("csr_name", name)
    .select("csr_name");
  if (error) return { error: new Error(`${error.message}. ${MIGRATION_HINT}`) };
  if (!data || !data.length) return { error: new Error(`The change wasn't saved. ${MIGRATION_HINT}`) };
  return { error: null };
}

export async function addCsr(name, team, userEmail) {
  const csr_name = clean(name).toUpperCase();
  if (!csr_name) return { error: new Error("Please enter a name.") };
  const { data, error } = await supabase
    .from("csr_roster")
    .insert({ csr_name, team: clean(team) || null, created_by: userEmail || "unknown" })
    .select("csr_name");
  if (error) {
    if (error.code === "23505") return { error: new Error(`${csr_name} is already on the roster.`) };
    return { error };
  }
  if (!data || !data.length) return { error: new Error(`The CSR wasn't added. ${MIGRATION_HINT}`) };
  return { error: null, name: csr_name };
}

export async function updateCsrTeam(name, team) {
  const { data, error } = await supabase
    .from("csr_roster").update({ team: clean(team) || null }).eq("csr_name", name).select("csr_name");
  if (error) return { error };
  if (!data || !data.length) return { error: new Error(`The team wasn't saved. ${MIGRATION_HINT}`) };
  return { error: null };
}

const RECORD_TABLES = ["performance_entries", "monthly_performance_entries", "qa_entries", "coaching_logs"];

// How many saved records each CSR has, across every table. Returns null if any table can't be read.
export async function countRecordsByCsr() {
  const results = await Promise.all(RECORD_TABLES.map(t => supabase.from(t).select("csr_name")));
  if (results.some(r => r.error)) return null;
  const counts = {};
  results.forEach(r => (r.data || []).forEach(row => {
    const k = nameKey(row.csr_name);
    if (k) counts[k] = (counts[k] || 0) + 1;
  }));
  return counts;
}

// Permanent delete — only allowed for a CSR with no saved records (typos, duplicates).
export async function deleteCsrIfUnused(name) {
  const counts = await countRecordsByCsr();
  if (counts === null) return { error: new Error("Couldn't check this CSR's records, so nothing was deleted.") };
  const n = counts[nameKey(name)] || 0;
  if (n > 0) return { error: new Error(`${name} has ${n} saved record${n > 1 ? "s" : ""}, so they can only be marked inactive.`) };
  const { data, error } = await supabase.from("csr_roster").delete().eq("csr_name", name).select("csr_name");
  if (error) return { error };
  if (!data || !data.length) return { error: new Error(`Nothing was deleted. ${MIGRATION_HINT}`) };
  return { error: null };
}
