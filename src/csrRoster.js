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
const TEAMS_HINT = "Run csr_roster_teams.sql in Supabase (SQL Editor) first.";
export const MAX_TEAMS = 2;

// Trims, drops blanks and duplicates (ignoring case), keeps at most 2.
export function cleanTeams(list) {
  const out = [];
  (list || []).forEach(t => {
    const v = clean(t);
    if (v && !out.some(o => o.toLowerCase() === v.toLowerCase())) out.push(v);
  });
  return out.slice(0, MAX_TEAMS);
}

// Reads the roster. Falls back gracefully if the SQL files haven't been run yet.
// Every row comes back with `teams` (0–2 names) and `team` (= the first one).
export async function fetchRoster() {
  let needsMigration = false, needsTeamsMigration = false;
  const tryCols = (cols) => supabase.from("csr_roster").select(cols).order("csr_name");
  let { data, error } = await tryCols("csr_name, team, teams, active, deactivated_at, deactivated_by");
  if (error) {
    needsTeamsMigration = true;
    ({ data, error } = await tryCols("csr_name, team, active, deactivated_at, deactivated_by"));
  }
  if (error) {
    needsMigration = true;
    ({ data, error } = await tryCols("csr_name, team"));
  }
  const rows = (!error && data ? data : [])
    .filter(r => clean(r.csr_name))
    .map(r => {
      const teams = cleanTeams(Array.isArray(r.teams) && r.teams.length ? r.teams : [r.team]);
      return { ...r, csr_name: clean(r.csr_name), active: r.active !== false, teams, team: teams[0] || null };
    });
  return { rows, needsMigration, needsTeamsMigration, error };
}

export function useCsrRoster() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fromDb, setFromDb] = useState(false);
  const [needsMigration, setNeedsMigration] = useState(false);
  const [needsTeamsMigration, setNeedsTeamsMigration] = useState(false);
  const loadedOnce = useRef(false);

  const refresh = useCallback(async () => {
    if (!loadedOnce.current) setLoading(true);
    const res = await fetchRoster();
    if (res.rows.length) { setRows(res.rows); setFromDb(true); }
    else { setRows(FALLBACK_CSR_NAMES.map(n => ({ csr_name: n, team: null, teams: [], active: true }))); setFromDb(false); }
    setNeedsMigration(res.needsMigration);
    setNeedsTeamsMigration(res.needsTeamsMigration);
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

  return { roster: rows, loading, fromDb, needsMigration, needsTeamsMigration, refresh, ...derived };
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

export async function addCsr(name, teams, userEmail) {
  const csr_name = clean(name).toUpperCase();
  if (!csr_name) return { error: new Error("Please enter a name.") };
  const list = cleanTeams(teams);
  const row = { csr_name, team: list[0] || null, created_by: userEmail || "unknown" };
  if (list.length) row.teams = list;
  const { data, error } = await supabase.from("csr_roster").insert(row).select("csr_name");
  if (error) {
    if (error.code === "23505") return { error: new Error(`${csr_name} is already on the roster.`) };
    if (/teams/.test(error.message || "")) return { error: new Error(`${error.message}. ${TEAMS_HINT}`) };
    return { error };
  }
  if (!data || !data.length) return { error: new Error(`The CSR wasn't added. ${MIGRATION_HINT}`) };
  return { error: null, name: csr_name };
}

export async function updateCsrTeams(name, teams) {
  const list = cleanTeams(teams);
  const { data, error } = await supabase
    .from("csr_roster")
    .update({ teams: list.length ? list : null, team: list[0] || null })
    .eq("csr_name", name)
    .select("csr_name");
  if (error) return { error: new Error(`${error.message}. ${TEAMS_HINT}`) };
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
