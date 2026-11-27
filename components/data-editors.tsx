"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Badge, Button, Dialog, DialogContent, DialogTrigger, Field, Input, Select, Tip } from "@/components/ui";
import { fmtDate, fmtInr, fmtInt } from "@/lib/format";
import { cn } from "@/lib/cn";

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error + (j.issues ? `: ${j.issues.map((i: { path: string; message: string }) => `${i.path} ${i.message}`).join("; ")}` : ""));
  return j;
}

// ------------------------------------------------------------------ marketing daily
type MRow = { activity_id: string; campaign_id: string; campaign_name: string; activity_date: string; impressions: number; clicks: number; reported_reach: number; landing_page_sessions: number; registration_starts: number; marketing_spend_inr: number; platform: string | null; note: string | null; origin: string; edited_at: string | null; source_snapshot: Record<string, unknown> | null };
const MFIELDS = [["impressions", "Impressions"], ["clicks", "Clicks"], ["reported_reach", "Reported reach"], ["landing_page_sessions", "Landing sessions"], ["registration_starts", "Registration starts"]] as const;

export function MarketingEditor({ campaigns, campaignId, defaultDate, pageSize = 12 }: { campaigns: { campaign_id: string; campaign_name: string }[]; campaignId?: string; defaultDate: string; pageSize?: number }) {
  const router = useRouter();
  const [rows, setRows] = useState<MRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState(campaignId ?? "");
  const [origin, setOrigin] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    const q = new URLSearchParams({ limit: String(pageSize), offset: String(page * pageSize) });
    if (filter) q.set("campaign", filter);
    if (origin) q.set("origin", origin);
    const j = await fetch(`/api/marketing?${q}`).then((r) => r.json());
    setRows(j.rows ?? []); setTotal(j.total ?? 0); setLoading(false);
  }, [filter, origin, page, pageSize]);
  useEffect(() => { load(); }, [load]);
  const done = async () => { await load(); router.refresh(); };
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await done(); } catch (e) { alert((e as Error).message); } };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2.5">
        {!campaignId && <Select value={filter} onChange={(e) => { setPage(0); setFilter(e.target.value); }} className="w-auto" aria-label="Campaign filter"><option value="">All campaigns</option>{campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</Select>}
        <Select value={origin} onChange={(e) => { setPage(0); setOrigin(e.target.value); }} className="w-auto" aria-label="Origin filter"><option value="">Source + app rows</option><option value="source">Workbook rows</option><option value="app">App-entered rows</option></Select>
        <span className="meta">{fmtInt(total)} rows</span>
        <div className="ml-auto"><MarketingDialog campaigns={campaigns} defaultCampaign={campaignId ?? filter} defaultDate={defaultDate} onSaved={done} trigger={<Button size="sm" variant="primary"><Plus className="h-3.5 w-3.5" /> Log daily activity</Button>} /></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-[12.5px]">
          <thead><tr className="border-b border-rule-2 text-left">{["Date", ...(campaignId ? [] : ["Campaign"]), "Impr.", "Clicks", "Reach", "Sessions", "Starts", "Spend", "Origin", ""].map((h, i) => <th key={i} className={cn("meta px-3 py-2 font-normal", i > (campaignId ? 0 : 1) && i < (campaignId ? 7 : 8) && "text-right")}>{h}</th>)}</tr></thead>
          <tbody className={cn(loading && "opacity-50")}>
            {rows.map((r) => (
              <tr key={r.activity_id} className="border-b border-rule hover:bg-sunk/40">
                <td className="mono px-3 py-1.5">{r.activity_date}<div className="text-[10.5px] text-ink-3">{r.activity_id}</div></td>
                {!campaignId && <td className="px-3 py-1.5">{r.campaign_name}</td>}
                {MFIELDS.map(([k]) => <td key={k} className="mono px-3 py-1.5 text-right">{fmtInt(r[k])}</td>)}
                <td className={cn("mono px-3 py-1.5 text-right", r.marketing_spend_inr < 0 && "text-coral-ink")}>{fmtInr(r.marketing_spend_inr)}</td>
                <td className="px-3 py-1.5">{r.origin === "app" ? <Badge tone="lime">app</Badge> : r.edited_at ? <Tip content={`Edited. Original workbook spend ${fmtInr(Number(r.source_snapshot?.marketing_spend_inr))}, clicks ${fmtInt(Number(r.source_snapshot?.clicks))}`}><Badge tone="amber" className="cursor-help">edited</Badge></Tip> : <Badge>source</Badge>}</td>
                <td className="px-2 py-1.5 text-right whitespace-nowrap">
                  <MarketingDialog campaigns={campaigns} row={r} defaultDate={defaultDate} onSaved={done} trigger={<Button size="icon" variant="ghost" aria-label="Edit row"><Pencil className="h-3.5 w-3.5" /></Button>} />
                  {r.origin === "source" && r.edited_at && <Button size="icon" variant="ghost" aria-label="Revert to workbook values" title="Revert to workbook values" onClick={() => act(() => send(`/api/marketing/${r.activity_id}/revert`, "POST"))}><RotateCcw className="h-3.5 w-3.5" /></Button>}
                  {r.origin === "app" && <Button size="icon" variant="ghost" aria-label="Delete row" onClick={() => confirm("Delete this app-entered row?") && act(() => send(`/api/marketing/${r.activity_id}`, "DELETE"))}><Trash2 className="h-3.5 w-3.5" /></Button>}
                </td>
              </tr>
            ))}
            {!loading && rows.length === 0 && <tr><td colSpan={10} className="px-3 py-5 text-center text-ink-3">No marketing records yet. Log daily activity to start tracking this campaign.</td></tr>}
          </tbody>
        </table>
      </div>
      {total > pageSize && (
        <div className="flex items-center justify-end gap-2 px-4 py-2">
          <span className="meta">page {page + 1} of {Math.ceil(total / pageSize)}</span>
          <Button size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button size="sm" disabled={(page + 1) * pageSize >= total} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

function MarketingDialog({ campaigns, row, defaultCampaign, defaultDate, onSaved, trigger }: { campaigns: { campaign_id: string; campaign_name: string }[]; row?: MRow; defaultCampaign?: string; defaultDate: string; onSaved: () => void; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const init = () => ({ campaign_id: row?.campaign_id ?? defaultCampaign ?? campaigns[0]?.campaign_id ?? "", activity_date: row?.activity_date ?? defaultDate, impressions: String(row?.impressions ?? 0), clicks: String(row?.clicks ?? 0), reported_reach: String(row?.reported_reach ?? 0), landing_page_sessions: String(row?.landing_page_sessions ?? 0), registration_starts: String(row?.registration_starts ?? 0), marketing_spend_inr: String(row?.marketing_spend_inr ?? 0), note: row?.note ?? "" });
  const [v, setV] = useState(init);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    const nums = Object.fromEntries(["impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr"].map((k) => [k, Number((v as Record<string, string>)[k])]));
    if (Object.entries(nums).some(([k, n]) => !Number.isInteger(n) || (k !== "marketing_spend_inr" && n < 0))) { setErr("Counts must be whole numbers ≥ 0; spend must be whole INR (negative = vendor credit)."); return; }
    setBusy(true);
    try {
      if (row) await send(`/api/marketing/${row.activity_id}`, "PATCH", { activity_date: v.activity_date, ...nums, note: v.note || null });
      else await send("/api/marketing", "POST", { campaign_id: v.campaign_id, activity_date: v.activity_date, ...nums, note: v.note || null });
      setOpen(false); onSaved();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(init()); setErr(null); } }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={row ? `Edit ${row.activity_id}` : "Log daily marketing activity"} description={row?.origin === "source" ? "Editing a workbook row. The original values are kept and you can revert at any time." : "Anonymous daily counts and net posted spend for one campaign and date."}>
        <form onSubmit={save} className="grid grid-cols-2 gap-3">
          <Field label="Campaign"><Select value={v.campaign_id} disabled={!!row} onChange={(e) => setV({ ...v, campaign_id: e.target.value })}>{campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</Select></Field>
          <Field label="Activity date (IST)"><Input type="date" className="mono" value={v.activity_date} onChange={(e) => setV({ ...v, activity_date: e.target.value })} required /></Field>
          {MFIELDS.map(([k, label]) => <Field key={k} label={label}><Input inputMode="numeric" className="mono" value={(v as Record<string, string>)[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
          <Field label="Net spend (₹)" hint="Negative for a vendor credit"><Input inputMode="numeric" className="mono" value={v.marketing_spend_inr} onChange={(e) => setV({ ...v, marketing_spend_inr: e.target.value })} /></Field>
          <Field label="Note" className="col-span-2"><Input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
          {err && <p className="col-span-2 text-[12.5px] text-coral-ink">{err}</p>}
          <div className="col-span-2 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>{row ? "Save changes" : "Add record"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ targets
type TRow = { target_id: string; target_version: string; effective_at: string; identified_external_people_goal: number; registration_goal: number; unique_external_visitors_goal: number; marketing_budget_inr: number; origin: string; note: string | null; edited_at: string | null };
export function TargetsEditor({ rows, effectiveId }: { rows: TRow[]; effectiveId: string | null }) {
  const router = useRouter();
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); router.refresh(); } catch (e) { alert((e as Error).message); } };
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-[12.5px]">
          <thead><tr className="border-b border-rule-2 text-left">{["Version", "Effective (IST)", "Identified", "Registrations", "Verified visitors", "Budget", "Origin", ""].map((h, i) => <th key={h + i} className={cn("meta px-3 py-2 font-normal", i >= 2 && i <= 5 && "text-right")}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.target_id} className={cn("border-b border-rule", r.target_id === effectiveId && "bg-lime-wash")}>
                <td className="px-3 py-2 font-medium">{r.target_version}{r.target_id === effectiveId && <Badge tone="ink" className="ml-2">in effect at snapshot</Badge>}{r.note && <div className="text-[11.5px] text-ink-3">{r.note}</div>}</td>
                <td className="mono px-3 py-2">{r.effective_at.replace("T", " ")}</td>
                <td className="mono px-3 py-2 text-right">{fmtInt(r.identified_external_people_goal)}</td>
                <td className="mono px-3 py-2 text-right">{fmtInt(r.registration_goal)}</td>
                <td className="mono px-3 py-2 text-right">{fmtInt(r.unique_external_visitors_goal)}</td>
                <td className="mono px-3 py-2 text-right">{fmtInr(r.marketing_budget_inr)}</td>
                <td className="px-3 py-2">{r.origin === "app" ? <Badge tone="lime">app</Badge> : r.edited_at ? <Badge tone="amber">edited</Badge> : <Badge>source</Badge>}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right">
                  <TargetDialog row={r} onSaved={() => router.refresh()} trigger={<Button size="icon" variant="ghost" aria-label="Edit target"><Pencil className="h-3.5 w-3.5" /></Button>} />
                  {r.origin === "source" && r.edited_at && <Button size="icon" variant="ghost" title="Revert to workbook values" aria-label="Revert" onClick={() => act(() => send(`/api/targets/${r.target_id}/revert`, "POST"))}><RotateCcw className="h-3.5 w-3.5" /></Button>}
                  {r.origin === "app" && <Button size="icon" variant="ghost" aria-label="Delete target" onClick={() => confirm("Delete this target version?") && act(() => send(`/api/targets/${r.target_id}`, "DELETE"))}><Trash2 className="h-3.5 w-3.5" /></Button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-2 px-4 py-2.5">
        <span className="text-[11.5px] text-ink-3">Each version applies from its effective timestamp until a later version starts. Snapshots use the latest version effective by the end of the selected day.</span>
        <TargetDialog onSaved={() => router.refresh()} trigger={<Button size="sm" variant="primary"><Plus className="h-3.5 w-3.5" /> New target version</Button>} />
      </div>
    </div>
  );
}
function TargetDialog({ row, onSaved, trigger }: { row?: TRow; onSaved: () => void; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const init = () => ({ target_version: row?.target_version ?? "", effective_date: row?.effective_at.slice(0, 10) ?? "", effective_time: row?.effective_at.slice(11, 16) ?? "09:00", identified_external_people_goal: String(row?.identified_external_people_goal ?? ""), registration_goal: String(row?.registration_goal ?? ""), unique_external_visitors_goal: String(row?.unique_external_visitors_goal ?? ""), marketing_budget_inr: String(row?.marketing_budget_inr ?? ""), note: row?.note ?? "" });
  const [v, setV] = useState(init);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setBusy(true);
    const nums = { identified_external_people_goal: Number(v.identified_external_people_goal), registration_goal: Number(v.registration_goal), unique_external_visitors_goal: Number(v.unique_external_visitors_goal), marketing_budget_inr: Number(v.marketing_budget_inr) };
    try {
      if (row) await send(`/api/targets/${row.target_id}`, "PATCH", { target_version: v.target_version, ...nums, note: v.note || null });
      else await send("/api/targets", "POST", { target_version: v.target_version, effective_date: v.effective_date, effective_time: v.effective_time, ...nums, note: v.note || null });
      setOpen(false); onSaved();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setV(init()); setErr(null); } }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={row ? "Edit target version" : "New target version"} description="Targets are versioned. Dashboards read the version effective at the selected snapshot.">
        <form onSubmit={save} className="grid grid-cols-2 gap-3">
          <Field label="Version label" className="col-span-2"><Input value={v.target_version} onChange={(e) => setV({ ...v, target_version: e.target.value })} required /></Field>
          <Field label="Effective date (IST)"><Input type="date" className="mono" disabled={!!row} value={v.effective_date} onChange={(e) => setV({ ...v, effective_date: e.target.value })} required /></Field>
          <Field label="Effective time"><Input type="time" className="mono" disabled={!!row} value={v.effective_time} onChange={(e) => setV({ ...v, effective_time: e.target.value })} /></Field>
          <Field label="Identified external people"><Input inputMode="numeric" className="mono" value={v.identified_external_people_goal} onChange={(e) => setV({ ...v, identified_external_people_goal: e.target.value })} required /></Field>
          <Field label="Registrations"><Input inputMode="numeric" className="mono" value={v.registration_goal} onChange={(e) => setV({ ...v, registration_goal: e.target.value })} required /></Field>
          <Field label="Verified external visitors"><Input inputMode="numeric" className="mono" value={v.unique_external_visitors_goal} onChange={(e) => setV({ ...v, unique_external_visitors_goal: e.target.value })} required /></Field>
          <Field label="Marketing budget (₹)"><Input inputMode="numeric" className="mono" value={v.marketing_budget_inr} onChange={(e) => setV({ ...v, marketing_budget_inr: e.target.value })} required /></Field>
          <Field label="Note" className="col-span-2"><Input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
          {err && <p className="col-span-2 text-[12.5px] text-coral-ink">{err}</p>}
          <div className="col-span-2 flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="primary" loading={busy}>Save target</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ people-level records
type AppRec = { kind: "registration" | "checkin" | "status"; id: string; label: string; campaign_id: string | null; at: string; status: string | null };
type Person = { person_id: string; person_name: string; person_type: string; registration_id: string | null; latest_status: string | null };

export function PeopleRecordsEditor({ campaigns, defaultDate }: { campaigns: { campaign_id: string; campaign_name: string }[]; defaultDate: string }) {
  const router = useRouter();
  const [recs, setRecs] = useState<AppRec[]>([]);
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [picked, setPicked] = useState<Person | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reg, setReg] = useState({ person_name: "", campaign_id: campaigns[0]?.campaign_id ?? "", registered_at: `${defaultDate}T10:00`, status: "confirmed" });
  const [st, setSt] = useState({ status: "cancelled", effective_at: `${defaultDate}T12:00` });
  const [chk, setChk] = useState({ occurred_at: `${defaultDate}T11:00`, result: "admitted", verification: "verified" });
  const loadRecs = useCallback(async () => setRecs(await fetch("/api/app-records").then((r) => r.json())), []);
  useEffect(() => { loadRecs(); }, [loadRecs]);
  useEffect(() => { const t = setTimeout(async () => setPeople(q.length >= 2 ? await fetch(`/api/people?q=${encodeURIComponent(q)}`).then((r) => r.json()) : []), 250); return () => clearTimeout(t); }, [q]);
  const run = async (label: string, fn: () => Promise<unknown>) => { setMsg(null); try { await fn(); setMsg(`${label} saved.`); await loadRecs(); router.refresh(); } catch (e) { setMsg((e as Error).message); } };
  return (
    <div className="grid gap-4 p-4 lg:grid-cols-3">
      <form className="flex flex-col gap-2.5 rounded-sm border border-rule p-3" onSubmit={(e) => { e.preventDefault(); run("Registration", () => send("/api/registrations", "POST", { ...reg, campaign_id: reg.campaign_id || null, person_type: "external" })); }}>
        <div className="text-[13px] font-semibold">Record a new registration</div>
        <p className="text-[11.5px] text-ink-3">Creates an external person, a registration and its first status version.</p>
        <Field label="Person name"><Input value={reg.person_name} onChange={(e) => setReg({ ...reg, person_name: e.target.value })} required /></Field>
        <Field label="Acquisition campaign"><Select value={reg.campaign_id} onChange={(e) => setReg({ ...reg, campaign_id: e.target.value })}><option value="">None (unattributed)</option>{campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Registered at (IST)"><Input type="datetime-local" className="mono" value={reg.registered_at} onChange={(e) => setReg({ ...reg, registered_at: e.target.value })} /></Field>
          <Field label="Initial status"><Select value={reg.status} onChange={(e) => setReg({ ...reg, status: e.target.value })}>{["interested", "confirmed", "waitlisted", "cancelled"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
        </div>
        <Button type="submit" variant="primary" size="sm" className="self-start">Save registration</Button>
      </form>
      <div className="flex flex-col gap-2.5 rounded-sm border border-rule p-3 lg:col-span-2">
        <div className="text-[13px] font-semibold">Change status or record a check-in for an existing person</div>
        <Input placeholder="Search by person ID or name (e.g. E0003 or Ishita)" value={q} onChange={(e) => setQ(e.target.value)} />
        {people.length > 0 && !picked && (
          <ul className="max-h-40 overflow-y-auto rounded-sm border border-rule">
            {people.map((p) => <li key={p.person_id}><button className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[12.5px] hover:bg-sunk" onClick={() => setPicked(p)}><span className="mono w-24">{p.person_id}</span><span className="flex-1">{p.person_name}</span><Badge>{p.person_type}</Badge>{p.latest_status && <Badge tone="outline">{p.latest_status}</Badge>}</button></li>)}
          </ul>
        )}
        {picked && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2 flex items-center gap-2 text-[12.5px]"><span className="mono">{picked.person_id}</span><span className="font-medium">{picked.person_name}</span><Badge>{picked.person_type}</Badge><button className="link ml-auto text-[12px]" onClick={() => { setPicked(null); setQ(""); }}>change person</button></div>
            <form className="flex flex-col gap-2 rounded-sm bg-canvas/60 p-2.5" onSubmit={(e) => { e.preventDefault(); if (!picked.registration_id) { setMsg("This person has no registration."); return; } run("Status version", () => send("/api/registrations/status", "POST", { registration_id: picked.registration_id, ...st })); }}>
              <div className="text-[12.5px] font-medium">New status version {picked.registration_id ? <span className="meta">({picked.registration_id})</span> : <span className="text-coral-ink">· no registration</span>}</div>
              <div className="grid grid-cols-2 gap-2">
                <Select value={st.status} onChange={(e) => setSt({ ...st, status: e.target.value })}>{["interested", "confirmed", "waitlisted", "cancelled"].map((s) => <option key={s}>{s}</option>)}</Select>
                <Input type="datetime-local" className="mono" value={st.effective_at} onChange={(e) => setSt({ ...st, effective_at: e.target.value })} />
              </div>
              <Button type="submit" size="sm" className="self-start" disabled={!picked.registration_id}>Add status version</Button>
            </form>
            <form className="flex flex-col gap-2 rounded-sm bg-canvas/60 p-2.5" onSubmit={(e) => { e.preventDefault(); run("Check-in", () => send("/api/checkins", "POST", { person_id: picked.person_id, ...chk, source: "manual" })); }}>
              <div className="text-[12.5px] font-medium">Record a check-in</div>
              <Input type="datetime-local" className="mono" value={chk.occurred_at} onChange={(e) => setChk({ ...chk, occurred_at: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <Select value={chk.result} onChange={(e) => setChk({ ...chk, result: e.target.value })}>{["admitted", "denied", "pending"].map((s) => <option key={s}>{s}</option>)}</Select>
                <Select value={chk.verification} onChange={(e) => setChk({ ...chk, verification: e.target.value })}>{["verified", "unverified"].map((s) => <option key={s}>{s}</option>)}</Select>
              </div>
              <Button type="submit" size="sm" className="self-start">Add check-in</Button>
            </form>
          </div>
        )}
        {msg && <p className={cn("text-[12.5px]", msg.endsWith("saved.") ? "text-good" : "text-coral-ink")}>{msg}</p>}
      </div>
      <div className="lg:col-span-3">
        <div className="mb-1.5 text-[12.5px] font-semibold">App-entered people-level records <span className="meta font-normal">({recs.length})</span></div>
        {recs.length === 0 ? <p className="text-[12.5px] text-ink-3">None yet. Records you add here are marked origin = app, respect the snapshot cutoff by their timestamps, and survive re-imports.</p> : (
          <table className="w-full text-[12.5px]"><tbody>
            {recs.map((r) => (
              <tr key={r.kind + r.id} className="border-b border-rule">
                <td className="py-1.5"><Badge tone="lime">{r.kind}</Badge></td><td className="mono">{r.id}</td><td>{r.label}</td><td className="mono">{r.campaign_id ?? "—"}</td><td className="mono">{new Date(r.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</td><td>{r.status}</td>
                <td className="text-right"><Button size="icon" variant="ghost" aria-label="Delete record" onClick={() => confirm(`Delete this ${r.kind}?`) && run("Deletion", () => send("/api/app-records", "DELETE", { kind: r.kind, id: r.id }))}><Trash2 className="h-3.5 w-3.5" /></Button></td>
              </tr>
            ))}
          </tbody></table>
        )}
      </div>
    </div>
  );
}
export { fmtDate };
