import { useState, useEffect, useMemo, useCallback } from "react";
import {
  useCsrRoster, setCsrActive, addCsr, updateCsrTeams, deleteCsrIfUnused, countRecordsByCsr, nameKey, cleanTeams,
} from "./csrRoster";

const KNOWN_TEAMS = [
  "Team Keljash","Team Tristan","Team Knathan","Team Lowii","Team Krizia","Team Bryan",
  "Team Wendell","Team Pikutin","Team Mark","Team Pao","Team Artemis",
];

const C = {
  navy:"#10183B", ink:"#17203E", muted:"#6D7892", border:"#E2E8F3", canvas:"#F5F7FC",
  violet:"#7027C7", violetSoft:"#F2ECFC", cyanDark:"#087D96", cyanSoft:"#EAFBFE",
  danger:"#C0394B", dangerSoft:"#FEF1F3", amber:"#92400e", amberSoft:"#fffbeb",
};
const input = { fontSize:13, border:`1px solid ${C.border}`, borderRadius:8, padding:"7px 12px", background:"#fff", color:C.ink, outline:"none", fontFamily:"inherit" };
const btn = (kind) => ({
  padding:"6px 12px", borderRadius:8, fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit", whiteSpace:"nowrap",
  ...(kind === "primary" ? { background:"linear-gradient(135deg,#7027C7,#12B9D6)", color:"#fff", border:"none" }
    : kind === "danger" ? { background:"#fff", color:C.danger, border:`1px solid #F5C7CF` }
    : kind === "warn"   ? { background:"#fff", color:C.amber, border:"1px solid #fcd34d" }
    : { background:"#fff", color:C.cyanDark, border:"1px solid #B7ECF5" }),
});

export default function CsrRosterManager({ user, onChanged }) {
  const { roster, loading, fromDb, needsMigration, needsTeamsMigration, refresh } = useCsrRoster();
  const [counts, setCounts] = useState(undefined);       // undefined = loading, null = unavailable
  const [filter, setFilter] = useState("active");
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newTeams, setNewTeams] = useState(["", ""]);
  const [busy, setBusy] = useState(null);                 // csr_name (or "__add__") being saved
  const [msg, setMsg] = useState(null);                   // { type:"ok"|"err", text }
  const [teamDrafts, setTeamDrafts] = useState({});      // csr_name → [team1, team2] being edited

  const loadCounts = useCallback(async () => { setCounts(await countRecordsByCsr()); }, []);
  useEffect(() => { loadCounts(); }, [loadCounts]);

  const say = (type, text) => { setMsg({ type, text }); if (type === "ok") setTimeout(() => setMsg(null), 4000); };
  const afterChange = async () => { await refresh(); onChanged?.(); };

  const teams = useMemo(
    () => [...new Set([...KNOWN_TEAMS, ...roster.flatMap(r => r.teams || [])])].sort(),
    [roster]
  );
  const activeCount = roster.filter(r => r.active).length;
  const inactiveCount = roster.length - activeCount;

  const rows = useMemo(() => roster
    .filter(r => filter === "all" || (filter === "active" ? r.active : !r.active))
    .filter(r => !search.trim() || r.csr_name.toLowerCase().includes(search.trim().toLowerCase())),
  [roster, filter, search]);

  const handleToggle = async (r) => {
    if (r.active && !window.confirm(
      `Mark ${r.csr_name} as inactive?\n\nAll of their scores and coaching history are kept. They'll be hidden from the entry forms, rankings and coaching list. You can reactivate them any time.`
    )) return;
    setBusy(r.csr_name);
    const { error } = await setCsrActive(r.csr_name, !r.active, user?.email);
    setBusy(null);
    if (error) return say("err", error.message);
    await afterChange();
    say("ok", r.active ? `${r.csr_name} is now inactive. Their records are kept.` : `${r.csr_name} is active again.`);
  };

  const handleDelete = async (r) => {
    if (!window.confirm(`Permanently delete ${r.csr_name} from the roster?\n\nThis can't be undone. It's only allowed because they have no saved records.`)) return;
    setBusy(r.csr_name);
    const { error } = await deleteCsrIfUnused(r.csr_name);
    setBusy(null);
    if (error) return say("err", error.message);
    await afterChange(); await loadCounts();
    say("ok", `${r.csr_name} was deleted from the roster.`);
  };

  const handleAdd = async (e) => {
    e.preventDefault();
    setBusy("__add__");
    const { error, name } = await addCsr(newName, newTeams, user?.email);
    setBusy(null);
    if (error) return say("err", error.message);
    setNewName(""); setNewTeams(["", ""]);
    await afterChange();
    say("ok", `${name} was added to the roster.`);
  };

  const teamsOf = (r) => teamDrafts[r.csr_name] ?? [r.teams?.[0] || "", r.teams?.[1] || ""];
  const setTeamDraft = (r, i, value) => {
    const next = [...teamsOf(r)]; next[i] = value;
    setTeamDrafts(p => ({ ...p, [r.csr_name]: next }));
  };
  const saveTeams = async (r) => {
    const draft = teamDrafts[r.csr_name];
    if (draft === undefined) return;
    const list = cleanTeams(draft);
    setTeamDrafts(p => { const n = { ...p }; delete n[r.csr_name]; return n; });
    if (list.join("|").toLowerCase() === (r.teams || []).join("|").toLowerCase()) return;
    setBusy(r.csr_name);
    const { error } = await updateCsrTeams(r.csr_name, list);
    setBusy(null);
    if (error) return say("err", error.message);
    await afterChange();
    say("ok", list.length ? `${r.csr_name}'s team${list.length > 1 ? "s were" : " was"} set to ${list.join(" + ")}.` : `${r.csr_name}'s team was cleared.`);
  };

  const chip = (val, label, n) => (
    <button type="button" onClick={() => setFilter(val)} style={{
      padding:"5px 14px", borderRadius:999, fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit",
      background: filter === val ? C.navy : "#fff", color: filter === val ? "#fff" : C.muted,
      border: `1px solid ${filter === val ? C.navy : C.border}`,
    }}>{label}{n !== undefined && <span style={{ marginLeft:6, opacity:0.75 }}>{n}</span>}</button>
  );

  const th = { padding:"10px 14px", textAlign:"left", fontSize:10, fontWeight:800, color:"#5B1BAA", background:C.canvas, letterSpacing:"0.08em", textTransform:"uppercase", whiteSpace:"nowrap" };
  const td = { padding:"10px 14px", borderBottom:"1px solid #EDF0F7", fontSize:13, color:C.ink, verticalAlign:"middle" };

  return (
    <div style={{ padding:28, background:C.canvas, minHeight:"100%", display:"flex", flexDirection:"column", gap:18 }}>
      <div>
        <h2 style={{ fontSize:18, fontWeight:800, color:C.ink, margin:0 }}>CSR Roster</h2>
        <p style={{ fontSize:13, color:C.muted, marginTop:4, maxWidth:720 }}>
          Mark a CSR <b>inactive</b> when they leave. Their scores, rankings history and coaching logs are all kept.
          They just stop appearing in the entry forms, current rankings and the coaching list. A CSR can only be
          deleted permanently if they have no saved records (for example, a misspelled name).
        </p>
      </div>

      {(needsMigration || (!loading && !fromDb)) && (
        <div style={{ padding:"12px 16px", borderRadius:10, background:C.amberSoft, border:"1px solid #fcd34d", color:C.amber, fontSize:13 }}>
          <b>One-time setup needed:</b> run <code>csr_roster_active.sql</code> in Supabase → SQL Editor, then refresh this page.
          Until then, CSRs can't be marked inactive.
        </div>
      )}
      {!needsMigration && needsTeamsMigration && fromDb && (
        <div style={{ padding:"12px 16px", borderRadius:10, background:C.amberSoft, border:"1px solid #fcd34d", color:C.amber, fontSize:13 }}>
          <b>One-time setup needed for 2 teams:</b> run <code>csr_roster_teams.sql</code> in Supabase → SQL Editor, then refresh this page.
          Until then, each CSR can only keep one team.
        </div>
      )}

      {msg && (
        <div style={{ padding:"10px 16px", borderRadius:10, fontSize:13, fontWeight:600,
          background: msg.type === "ok" ? C.cyanSoft : C.dangerSoft, color: msg.type === "ok" ? C.cyanDark : C.danger,
          border:`1px solid ${msg.type === "ok" ? "#B7ECF5" : "#F5C7CF"}`, display:"flex", justifyContent:"space-between", gap:12 }}>
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} style={{ background:"none", border:"none", cursor:"pointer", color:"inherit", fontWeight:800 }}>×</button>
        </div>
      )}

      {/* Add CSR */}
      <form onSubmit={handleAdd} style={{ background:"#fff", border:`1px solid ${C.border}`, borderRadius:12, padding:"14px 16px", display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
        <span style={{ fontSize:12, fontWeight:800, color:C.muted, textTransform:"uppercase", letterSpacing:"0.08em" }}>Add CSR</span>
        <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Full name" style={{ ...input, minWidth:260 }} />
        <input value={newTeams[0]} onChange={e => setNewTeams(([, b]) => [e.target.value, b])} placeholder="Team (optional)" list="roster-teams" style={{ ...input, minWidth:170 }} />
        <input value={newTeams[1]} onChange={e => setNewTeams(([a]) => [a, e.target.value])} placeholder="2nd team (optional)" list="roster-teams" disabled={!newTeams[0].trim()} style={{ ...input, minWidth:170, opacity: newTeams[0].trim() ? 1 : 0.5 }} />
        <button type="submit" disabled={busy === "__add__" || !newName.trim()} style={{ ...btn("primary"), opacity: (busy === "__add__" || !newName.trim()) ? 0.5 : 1 }}>
          {busy === "__add__" ? "Adding…" : "+ Add"}
        </button>
      </form>
      <datalist id="roster-teams">{teams.map(t => <option key={t} value={t} />)}</datalist>

      {/* Filters */}
      <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
        {chip("active", "Active", activeCount)}
        {chip("inactive", "Inactive", inactiveCount)}
        {chip("all", "All", roster.length)}
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name…" style={{ ...input, marginLeft:"auto", minWidth:220 }} />
      </div>

      {/* Table */}
      <div style={{ background:"#fff", border:`1px solid ${C.border}`, borderRadius:12, overflow:"hidden" }}>
        <div style={{ overflowX:"auto" }}>
          <table style={{ width:"100%", borderCollapse:"collapse" }}>
            <thead><tr>{["CSR Name","Team(s) · up to 2","Saved Records","Status",""].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} style={{ ...td, textAlign:"center", color:C.muted, padding:32 }}>Loading roster…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={5} style={{ ...td, textAlign:"center", color:C.muted, padding:32 }}>
                  {filter === "inactive" ? "No inactive CSRs." : "No CSRs match."}
                </td></tr>
              ) : rows.map(r => {
                const n = counts ? (counts[nameKey(r.csr_name)] || 0) : null;
                const canDelete = counts && n === 0;
                const isBusy = busy === r.csr_name;
                return (
                  <tr key={r.csr_name} style={{ background: r.active ? "#fff" : "#FAFBFD", opacity: isBusy ? 0.6 : 1 }}>
                    <td style={{ ...td, fontWeight:700, color: r.active ? C.ink : C.muted }}>
                      {r.csr_name}
                      {!r.active && <span style={{ marginLeft:8, fontSize:10, fontWeight:800, padding:"2px 8px", borderRadius:99, background:"#EEF1F6", color:C.muted, border:`1px solid ${C.border}` }}>INACTIVE</span>}
                    </td>
                    <td style={td}>
                      {/* Saves when focus leaves both boxes (moving from box 1 to box 2 doesn't save yet). */}
                      <div
                        style={{ display:"flex", gap:6, alignItems:"center" }}
                        onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) saveTeams(r); }}
                      >
                        {[0, 1].map(i => {
                          const vals = teamsOf(r);
                          const off = isBusy || !fromDb || (i === 1 && (needsTeamsMigration || !vals[0].trim()));
                          return (
                            <input
                              key={i}
                              value={vals[i]}
                              onChange={e => setTeamDraft(r, i, e.target.value)}
                              onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
                              list="roster-teams" placeholder={i === 0 ? "—" : "+ 2nd team"} disabled={off}
                              style={{ ...input, padding:"5px 10px", width:150, fontSize:12, opacity: off && i === 1 ? 0.45 : 1 }}
                            />
                          );
                        })}
                      </div>
                    </td>
                    <td style={{ ...td, color:C.muted }}>{counts === undefined ? "…" : n === null ? "—" : n}</td>
                    <td style={{ ...td, fontSize:12, color:C.muted }}>
                      {r.active
                        ? <span style={{ color:C.cyanDark, fontWeight:700 }}>● Active</span>
                        : <>Inactive{r.deactivated_at && <> since {new Date(r.deactivated_at).toLocaleDateString("en-PH", { month:"short", day:"numeric", year:"numeric" })}</>}
                            {r.deactivated_by && <> · {String(r.deactivated_by).split("@")[0]}</>}</>}
                    </td>
                    <td style={{ ...td, textAlign:"right" }}>
                      <div style={{ display:"inline-flex", gap:6 }}>
                        <button onClick={() => handleToggle(r)} disabled={isBusy || !fromDb} style={btn(r.active ? "warn" : "default")}>
                          {r.active ? "Mark inactive" : "Reactivate"}
                        </button>
                        {canDelete && (
                          <button onClick={() => handleDelete(r)} disabled={isBusy} title="Only possible because this CSR has no saved records" style={btn("danger")}>
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ padding:"8px 14px", borderTop:`1px solid ${C.border}`, fontSize:11, color:C.muted }}>
          {activeCount} active · {inactiveCount} inactive · Delete only appears for CSRs with no saved records.
        </div>
      </div>
    </div>
  );
}
