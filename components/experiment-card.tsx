"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ListPlus, Pencil, Trash2 } from "lucide-react";
import type { RankedExperiment } from "@/lib/analytics/experiments";
import { experimentTaskTemplates } from "@/lib/experiment-tasks";
import { Badge, Button, Dialog, DialogContent, DialogTrigger, KindTag, Select, Tip } from "@/components/ui";
import { ExperimentFormDialog, DECISION_TEXT } from "@/components/experiment-form";
import { EXPERIMENT_DECISIONS, EXPERIMENT_STATUSES } from "@/lib/schemas";
import { fmtDate, fmtInr, fmtInt, fmtPct } from "@/lib/format";
import { cn } from "@/lib/cn";

export type Baseline = { names: string[]; spend: number; registrants: number; attendees: number; cpr: number | null; cpa: number | null; show: number | null; clickToStart: number | null };
type Verdict = { verdict: string; text: string; kpiLabel: string | null; baselineValue: number | null; unit: string | null };

const decisionTone = (d: string) => (d === "double_down" ? "lime" : d === "reject" ? "coral" : d === "reduce" ? "amber" : "neutral") as "lime" | "coral" | "amber" | "neutral";
const fmtKpi = (v: number | null, unit: string | null) => (v == null ? "—" : unit === "inr" ? fmtInr(v) : unit === "pct" ? fmtPct(v) : fmtInt(v));

export function ExperimentCard({ e, baseline, verdict, team, campaigns, today, maxIce }: { e: RankedExperiment; baseline: Baseline | null; verdict: Verdict; team: { owner_id: string; owner_name: string }[]; campaigns: { campaign_id: string; campaign_name: string }[]; today: string; maxIce: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(e.rank <= 1);
  const [busy, setBusy] = useState(false);
  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    const r = await fetch(`/api/experiments/${e.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (!r.ok) alert((await r.json()).error); else router.refresh();
  };
  const del = async () => { if (!confirm(`Delete “${e.title}”? Linked tasks keep existing but lose the link.`)) return; await fetch(`/api/experiments/${e.id}`, { method: "DELETE" }); router.refresh(); };
  return (
    <article className={cn("panel overflow-hidden", e.decision === "reject" && "opacity-[.92]")}>
      <div className="grid grid-cols-[48px_minmax(0,1fr)] gap-0 sm:grid-cols-[56px_minmax(0,1fr)_auto]">
        <div className={cn("flex flex-col items-center justify-start border-r border-rule pt-4", e.rank === 1 ? "bg-lime" : "bg-canvas/60")}>
          <span className="display text-[34px]">{e.rank}</span>
          <span className="meta mt-0.5">rank</span>
        </div>
        <div className="min-w-0 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[16px] font-semibold leading-tight">{e.title}</h3>
            <Badge tone={decisionTone(e.decision)}>{DECISION_TEXT[e.decision]}</Badge>
            <Badge tone="outline">{e.status}</Badge>
            {e.priority_override != null && <Tip content="Manual rank overrides ICE ordering"><Badge tone="ink">manual rank</Badge></Tip>}
          </div>
          <p className="mt-1.5 max-w-[90ch] text-[13px] leading-snug text-ink-2">{e.description}</p>
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-[12px] md:grid-cols-5">
            <div>
              <div className="text-ink-3">ICE</div>
              <div className="mono text-[15px] font-medium">{e.ice}</div>
              <div className="mt-1 h-1 w-full rounded-full bg-sunk"><div className="h-full rounded-full bg-ink" style={{ width: `${(e.ice / maxIce) * 100}%` }} /></div>
              <div className="mono mt-0.5 text-[10.5px] text-ink-3">I{e.impact} × C{e.confidence} × E{e.ease}</div>
            </div>
            <div><div className="text-ink-3">Est. registrations</div><div className="mono text-[15px] font-medium">+{fmtInt(e.est_incremental_registrations)}</div><div className="mono text-[10.5px] text-ink-3">net +{fmtInt(e.net_registrations)}</div></div>
            <div><div className="text-ink-3">Est. verified attendees</div><div className="mono text-[15px] font-medium">+{fmtInt(e.est_incremental_attendees)}</div><div className="mono text-[10.5px] text-ink-3">net +{fmtInt(e.net_attendees)} after {fmtPct(e.overlap_pct / 100, 0)} overlap</div></div>
            <div><div className="text-ink-3">Budget</div><div className="mono text-[15px] font-medium">{fmtInr(e.budget_inr)}</div><div className="mono text-[10.5px] text-ink-3">{fmtInr(e.cost_per_net_attendee)} per net attendee</div></div>
            <div><div className="text-ink-3">Owner · window</div><div className="text-[13px] font-medium">{e.owner_name ?? "Unassigned"}</div><div className="mono text-[10.5px] text-ink-3">{fmtDate(e.start_date)} → {fmtDate(e.end_date, "long")}</div></div>
          </div>
        </div>
        <div className="col-span-2 flex flex-row flex-wrap items-start gap-1.5 border-t border-rule p-3 sm:col-span-1 sm:flex-col sm:border-l sm:border-t-0">
          <Select value={e.status} onChange={(ev) => patch({ status: ev.target.value })} disabled={busy} className="h-7 w-[130px] text-[12px]" aria-label="Status">{EXPERIMENT_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select>
          <Select value={e.decision} onChange={(ev) => patch({ decision: ev.target.value })} disabled={busy} className="h-7 w-[130px] text-[12px]" aria-label="Decision">{EXPERIMENT_DECISIONS.map((d) => <option key={d} value={d}>{DECISION_TEXT[d]}</option>)}</Select>
          <Select value={e.owner_id ?? ""} onChange={(ev) => patch({ owner_id: ev.target.value || null })} disabled={busy} className="h-7 w-[130px] text-[12px]" aria-label="Owner"><option value="">Unassigned</option>{team.map((t) => <option key={t.owner_id} value={t.owner_id}>{t.owner_name}</option>)}</Select>
          <div className="flex gap-1">
            <ExperimentFormDialog exp={e} team={team} campaigns={campaigns} trigger={<Button size="icon" variant="ghost" aria-label="Edit experiment"><Pencil className="h-3.5 w-3.5" /></Button>} />
            <ConvertToTasks e={e} today={today} />
            <Button size="icon" variant="ghost" aria-label="Delete experiment" onClick={del}><Trash2 className="h-3.5 w-3.5" /></Button>
          </div>
        </div>
      </div>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-1.5 border-t border-rule px-4 py-2 text-left text-[12.5px] font-medium text-ink-2 hover:bg-sunk/50" aria-expanded={open}>
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} /> {open ? "Hide" : "Show"} rationale, evidence, test design and thresholds
        <span className="ml-auto flex items-center gap-2"><span className={cn("h-1.5 w-1.5 rounded-full", verdict.verdict === "meeting_success" ? "bg-lime-deep" : verdict.verdict === "below_failure" ? "bg-coral" : "bg-ink-3")} /><span className="meta">{verdict.text}</span></span>
      </button>
      {open && (
        <div className="grid gap-4 border-t border-rule bg-canvas/40 p-4 lg:grid-cols-3">
          <div className="flex flex-col gap-3 text-[12.5px]">
            <Block title="Strategic rationale">{e.rationale}</Block>
            <Block title="Why these ICE scores">
              <ul className="space-y-1"><li><b>Impact {e.impact}</b> — {e.impact_note ?? "—"}</li><li><b>Confidence {e.confidence}</b> — {e.confidence_note ?? "—"}</li><li><b>Ease {e.ease}</b> — {e.ease_note ?? "—"}</li></ul>
            </Block>
            <Block title="Resources">{e.resources}</Block>
            <Block title="Timeline">{e.timeline}</Block>
          </div>
          <div className="flex flex-col gap-3 text-[12.5px]">
            <div className="rounded-sm border border-rule bg-paper p-3">
              <div className="mb-2 flex items-center justify-between"><span className="text-[12.5px] font-semibold">Historical evidence</span><KindTag kind="observed" /></div>
              {baseline ? (
                <>
                  <div className="meta mb-1.5">{baseline.names.join(", ")} · CampusFest 2025, at the selected snapshot</div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                    {[["Net spend", fmtInr(baseline.spend)], ["Attributed registrants", fmtInt(baseline.registrants)], ["Attributed verified", fmtInt(baseline.attendees)], ["Cost / registration", fmtInr(baseline.cpr)], ["Cost / verified attendee", fmtInr(baseline.cpa)], ["Registration → attendance", fmtPct(baseline.show)]].map(([k, v]) => <div key={k} className="flex justify-between gap-2"><dt className="text-ink-3">{k}</dt><dd className="mono">{v}</dd></div>)}
                  </dl>
                </>
              ) : <p className="text-ink-3">No historical channel linked.</p>}
            </div>
            <div className="rounded-sm border border-amber/50 bg-paper p-3">
              <div className="mb-1.5 flex items-center justify-between"><span className="text-[12.5px] font-semibold">Estimate basis</span><KindTag kind="assumption" /></div>
              <p className="leading-snug text-ink-2">{e.estimate_basis ?? "—"}</p>
            </div>
            <Block title="Risks">{e.risks}</Block>
          </div>
          <div className="flex flex-col gap-3 text-[12.5px]">
            <Block title="Test design">{e.test_design}</Block>
            <Block title="Critical variable">{e.critical_variable}</Block>
            <div className="rounded-sm border border-rule bg-paper p-3">
              <div className="text-[12.5px] font-semibold">Primary KPI</div>
              <div className="mt-0.5">{e.primary_kpi ?? "—"}</div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div className="rounded-xs bg-lime-wash p-2"><div className="meta">Scale if</div><div className="leading-snug">{e.success_threshold ?? "—"}</div></div>
                <div className="rounded-xs bg-coral-wash p-2"><div className="meta">Stop / change if</div><div className="leading-snug">{e.failure_threshold ?? "—"}</div></div>
              </div>
              {verdict.kpiLabel && <div className="mono mt-2 text-[11px] text-ink-3">Monitoring: {verdict.kpiLabel} · historical baseline {fmtKpi(verdict.baselineValue, verdict.unit)} · success {fmtKpi(e.success_value, verdict.unit)} · failure {fmtKpi(e.failure_value, verdict.unit)}</div>}
              <div className="mt-2 text-[12px] font-medium">{verdict.text}</div>
            </div>
            <Block title="Corrective action">{e.corrective_action}</Block>
            {e.secondary_kpis.length > 0 && <Block title="Secondary KPIs"><ul className="list-disc pl-4">{e.secondary_kpis.map((k) => <li key={k}>{k}</li>)}</ul></Block>}
            <div className="flex flex-wrap gap-2">
              <Link href={`/tasks?experiment=${e.id}`} className="link text-[12px]">{e.task_count} linked task{e.task_count === 1 ? "" : "s"} ({e.open_task_count} open)</Link>
              {e.linked_campaign_id && <Link href={`/campaigns/${e.linked_campaign_id}`} className="link text-[12px]">Linked campaign: {e.linked_campaign_name}</Link>}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return <div><div className="meta mb-0.5">{title}</div><div className="leading-snug text-ink">{children || "—"}</div></div>;
}

function ConvertToTasks({ e, today }: { e: RankedExperiment; today: string }) {
  const router = useRouter();
  const tpl = experimentTaskTemplates(e, today);
  const [open, setOpen] = useState(false);
  const [keys, setKeys] = useState<string[]>(tpl.map((t) => t.key));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/experiments/${e.id}/tasks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ keys }) });
    const j = await r.json(); setBusy(false);
    if (!r.ok) { setMsg(j.error); return; }
    setOpen(false); router.refresh();
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="icon" variant="ghost" aria-label="Convert to tasks" title="Convert to tasks"><ListPlus className="h-3.5 w-3.5" /></Button></DialogTrigger>
      <DialogContent title="Convert experiment into tasks" description={`Tasks are linked to “${e.title}”${e.linked_campaign_name ? ` and ${e.linked_campaign_name}` : ""}, owned by ${e.owner_name ?? "nobody yet"}.`}>
        <ul className="flex flex-col gap-2">
          {tpl.map((t) => (
            <li key={t.key}>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-sm border border-rule p-2.5 hover:border-ink">
                <input type="checkbox" className="mt-1" checked={keys.includes(t.key)} onChange={(ev) => setKeys(ev.target.checked ? [...keys, t.key] : keys.filter((k) => k !== t.key))} />
                <div className="min-w-0 flex-1"><div className="text-[13px] font-medium">{t.title}</div><div className="mt-0.5 line-clamp-2 text-[12px] text-ink-3">{t.description}</div></div>
                <div className="text-right"><div className="mono text-[11.5px]">{fmtDate(t.due_date, "long")}</div><Badge>{t.priority}</Badge></div>
              </label>
            </li>
          ))}
        </ul>
        {msg && <p className="mt-2 text-[12.5px] text-coral-ink">{msg}</p>}
        <div className="mt-4 flex justify-end gap-2"><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" onClick={go} loading={busy} disabled={!keys.length}>Create {keys.length} task{keys.length === 1 ? "" : "s"}</Button></div>
      </DialogContent>
    </Dialog>
  );
}
