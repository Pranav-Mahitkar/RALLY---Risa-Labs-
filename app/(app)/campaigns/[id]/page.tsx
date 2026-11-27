import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { getAppContext } from "@/lib/server/context";
import { getOptions } from "@/lib/server/options";
import { getCampaignMetrics, getDailyTrend, getUnderperformingCampaigns, portfolioTotals } from "@/lib/analytics/metrics";
import { listExperiments, DECISION_LABEL } from "@/lib/analytics/experiments";
import { getCampaignRow, listTasks, listTeam } from "@/lib/repo";
import { isGeminiConfigured } from "@/lib/ai/analyst";
import { CampaignTrendChart } from "@/components/charts";
import { CampaignFormDialog } from "@/components/campaign-form";
import { TaskDialog } from "@/components/task-dialog";
import { STATUS_LABEL } from "@/lib/labels";
import { MarketingEditor } from "@/components/data-editors";
import { AiDiagnosis, QuickControls } from "@/components/campaign-controls";
import { Badge, Button, KindTag, ProgressBar } from "@/components/ui";
import { fmtDate, fmtInr, fmtInt, fmtPct } from "@/lib/format";
import { cn } from "@/lib/cn";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const [all, trend, tasks, exps, flags, team, options] = await Promise.all([
    getCampaignMetrics({ asOf: ctx.asOf }), getDailyTrend(ctx.asOf, id), listTasks({ campaignId: id }), listExperiments(), getUnderperformingCampaigns(ctx.asOf), listTeam(), getOptions(),
  ]);
  const row = await getCampaignRow(id);
  const c = all.find((x) => x.campaign_id === id);
  if (!c) notFound();
  const tot = portfolioTotals(all.filter((x) => x.spend > 0 || x.registrants > 0));
  const myFlags = flags.flags.filter((f) => f.campaign_id === id);
  const linked = exps.filter((e) => e.linked_campaign_id === id || e.baseline_channel_ids.includes(id));
  const cmp = (v: number | null, avg: number | null, lowerBetter: boolean) => (v == null || avg == null ? null : (lowerBetter ? v <= avg : v >= avg) ? "better" : "worse");
  const kpis: { label: string; value: string; avg?: string; state?: "better" | "worse" | null; kind: "people" | "anonymous" | "attributed" | "observed" }[] = [
    { label: "Net spend", value: fmtInr(c.spend), avg: c.credits ? `incl. ${fmtInr(c.credits)} credits` : undefined, kind: "observed" },
    { label: "Attributed registrants", value: fmtInt(c.registrants), avg: `${fmtInt(c.confirmed)} confirmed · ${fmtInt(c.cancelled)} cancelled`, kind: "attributed" },
    { label: "Attributed verified attendees", value: fmtInt(c.attendees), kind: "attributed" },
    { label: "Cost per registration", value: fmtInr(c.cost_per_registration), avg: `avg ${fmtInr(tot.cost_per_registration)}`, state: cmp(c.cost_per_registration, tot.cost_per_registration, true), kind: "attributed" },
    { label: "Cost per verified attendee", value: fmtInr(c.cost_per_attendee), avg: `avg ${fmtInr(tot.cost_per_attendee)}`, state: cmp(c.cost_per_attendee, tot.cost_per_attendee, true), kind: "attributed" },
    { label: "Registration → attendance", value: fmtPct(c.registration_to_attendance), avg: `avg ${fmtPct(tot.registration_to_attendance)}`, state: cmp(c.registration_to_attendance, tot.registration_to_attendance, false), kind: "attributed" },
  ];
  const funnel: { label: string; value: number; kind: "anon" | "people"; rate?: string }[] = [
    { label: "Impressions", value: c.impressions, kind: "anon" },
    { label: "Clicks", value: c.clicks, kind: "anon", rate: `CTR ${fmtPct(c.ctr, 2)}` },
    { label: "Landing sessions", value: c.sessions, kind: "anon", rate: `${fmtPct(c.sessions / Math.max(1, c.clicks))} of clicks` },
    { label: "Registration starts", value: c.registration_starts, kind: "anon", rate: `${fmtPct(c.click_to_start)} of clicks (avg ${fmtPct(tot.click_to_start)})` },
    { label: "Identified (first touch)", value: c.identified, kind: "people" },
    { label: "Identified who started a form", value: c.identified_starters, kind: "people" },
    { label: "Registrants", value: c.registrants, kind: "people", rate: `${fmtPct(c.starter_to_registrant)} of identified starters` },
    { label: "Verified attendees", value: c.attendees, kind: "people", rate: `${fmtPct(c.registration_to_attendance)} of registrants` },
  ];
  return (
    <div className="flex flex-col gap-4">
      <Link href="/campaigns" className="meta inline-flex items-center gap-1 hover:text-ink"><ArrowLeft className="h-3 w-3" /> All campaigns</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[28px] font-bold leading-tight tracking-tight">{c.campaign_name}</h1>
            <Badge tone={c.status === "active" ? "ink" : c.status === "paused" ? "amber" : "neutral"}>{c.status}</Badge>
            <Badge tone="outline">{c.phase === "live" ? "live at snapshot" : c.phase === "ended" ? "ended at snapshot" : c.phase === "planned" ? "not started at snapshot" : "unscheduled"}</Badge>
            {c.origin === "app" && <Badge tone="lime">app-created</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 text-[12.5px] text-ink-2">
            <span className="mono">{c.campaign_id}</span><span>{c.channel.replace(/_/g, " ")}</span><span>Owner: {c.owner_name ?? "unassigned"}</span>
            <span className="mono">{fmtDate(c.planned_start, "long")} → {fmtDate(c.planned_end, "long")}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <TaskDialog options={options} initial={{ campaign_id: c.campaign_id, owner_id: c.owner_id ?? "" }} trigger={<Button><Plus className="h-4 w-4" /> Task</Button>} />
          <CampaignFormDialog team={[...team]} campaignId={c.campaign_id} isSource={c.origin === "source"} initial={{ campaign_name: c.campaign_name, channel: c.channel, owner_id: c.owner_id, status: c.status, planned_start: c.planned_start, planned_end: c.planned_end, budget_inr: c.budget_inr, registration_goal: c.registration_goal, attendee_goal: c.attendee_goal, target_audience: c.target_audience, objective: c.objective }} trigger={<Button variant="primary"><Pencil className="h-3.5 w-3.5" /> Edit campaign</Button>} />
        </div>
      </div>

      <section className="panel grid grid-cols-2 divide-x divide-y divide-rule md:grid-cols-3 xl:grid-cols-6 xl:divide-y-0">
        {kpis.map((k) => (
          <div key={k.label} className="flex flex-col gap-1 p-4">
            <div className="flex items-center justify-between gap-1"><span className="text-[12px] font-medium text-ink-2">{k.label}</span></div>
            <div className={cn("num text-[24px] font-semibold leading-none", k.state === "worse" && "text-coral-ink")}>{k.value}</div>
            {k.avg && <div className="mono text-[11px] text-ink-3">{k.avg}</div>}
          </div>
        ))}
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <section className="panel"><div className="panel-head"><h2 className="panel-title">Historical trend</h2><span className="meta">daily · up to {ctx.asOf}</span></div><div className="p-4"><CampaignTrendChart data={trend} /></div></section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">Conversion path</h2><div className="flex gap-1.5"><KindTag kind="anonymous" /><KindTag kind="attributed" /></div></div>
            <ol className="divide-y divide-rule">
              {funnel.map((f, i) => (
                <li key={f.label} className={cn("grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-2", i === 4 && "border-t-2 border-rule-2")}>
                  <div>
                    <div className="flex items-center gap-2 text-[13px]"><span className={cn("h-2 w-2 rounded-[2px]", f.kind === "anon" ? "hatch border border-ink-3/60" : "bg-ink")} />{f.label}</div>
                    {f.rate && <div className="mono ml-4 text-[11px] text-ink-3">{f.rate}</div>}
                  </div>
                  <span className="mono text-[14px] font-medium">{fmtInt(f.value)}</span>
                </li>
              ))}
            </ol>
            <p className="px-4 py-2.5 text-[11.5px] text-ink-3">The hatched rows are anonymous event counts; the solid rows are distinct people. The two groups are not divided by each other.</p>
          </section>
        </div>
        <div className="flex flex-col gap-4">
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">AI diagnosis</h2><span className="meta">Gemini · grounded in live data</span></div>
            {myFlags.length > 0 && (
              <ul className="border-b border-rule px-4 py-3 text-[12.5px]">
                <li className="meta mb-1">Rule-based flags</li>
                {myFlags.map((f) => <li key={f.metric} className="flex gap-2 py-0.5"><span className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", f.severity === "high" ? "bg-coral" : "bg-amber")} />{f.explanation}</li>)}
              </ul>
            )}
            <AiDiagnosis campaignName={c.campaign_name} aiConfigured={isGeminiConfigured()} />
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">Budget utilisation</h2><span className="meta">{c.budget_inr ? `${fmtPct(c.budget_used)} of allocation` : "no allocation set"}</span></div>
            <div className="p-4 pb-0">
              <ProgressBar value={c.budget_used} tone={(c.budget_used ?? 0) >= 1 ? "coral" : (c.budget_used ?? 0) >= 0.85 ? "amber" : "ink"} />
              <div className="mono mt-1.5 flex justify-between text-[11.5px] text-ink-2"><span>{fmtInr(c.spend)} spent</span><span>{c.budget_inr ? fmtInr(c.budget_inr) : "—"}</span></div>
            </div>
            <QuickControls id={c.campaign_id} status={c.status} budget={c.budget_inr} notes={(row?.notes as string | null) ?? null} team={[...team]} ownerId={c.owner_id} />
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">Tasks</h2><span className="meta">{tasks.filter((t) => t.status !== "completed").length} open</span></div>
            <ul className="divide-y divide-rule">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-center gap-2 px-4 py-2 text-[12.5px]">
                  <span className={cn("flex-1", t.status === "completed" && "text-ink-3 line-through")}>{t.title}</span>
                  <span className="text-ink-3">{t.owner_name ?? "—"}</span>
                  <span className={cn("mono", t.due_date && t.due_date < ctx.today && t.status !== "completed" ? "text-coral-ink" : "text-ink-3")}>{fmtDate(t.due_date)}</span>
                  <Badge>{STATUS_LABEL[t.status]}</Badge>
                </li>
              ))}
              {tasks.length === 0 && <li className="px-4 py-3 text-[12.5px] text-ink-3">No tasks linked to this campaign yet.</li>}
            </ul>
          </section>
          <section className="panel">
            <div className="panel-head"><h2 className="panel-title">Experiments</h2><Link href="/experiments" className="meta link">portfolio</Link></div>
            <ul className="divide-y divide-rule">
              {linked.map((e) => <li key={e.id} className="flex items-center gap-2 px-4 py-2 text-[12.5px]"><span className="flex-1">{e.title}</span><Badge tone="outline">{e.status}</Badge><Badge tone={e.decision === "double_down" ? "lime" : e.decision === "reject" ? "coral" : "neutral"}>{DECISION_LABEL[e.decision]}</Badge></li>)}
              {linked.length === 0 && <li className="px-4 py-3 text-[12.5px] text-ink-3">No experiments use this campaign.</li>}
            </ul>
          </section>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Daily marketing records</h2><span className="meta">edit to test how changes flow through analytics</span></div>
        <MarketingEditor campaigns={options.campaigns} campaignId={c.campaign_id} defaultDate={ctx.asOf} />
      </section>
      {(c.target_audience || c.objective) && (
        <section className="panel grid gap-4 p-4 md:grid-cols-2 text-[13px]">
          <div><div className="meta mb-1">Target audience (description, not a count)</div>{c.target_audience}</div>
          <div><div className="meta mb-1">Objective (purpose, not an outcome)</div>{c.objective}</div>
        </section>
      )}
    </div>
  );
}
