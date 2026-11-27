import { Plus } from "lucide-react";
import { getAppContext } from "@/lib/server/context";
import { getCampaignMetrics, portfolioTotals } from "@/lib/analytics/metrics";
import { getExperimentPerformance, listExperiments, rankExperiments, KPI_METRICS } from "@/lib/analytics/experiments";
import { getOptions } from "@/lib/server/options";
import { listTeam } from "@/lib/repo";
import { PageHeader } from "@/components/page-header";
import { ExperimentCard, type Baseline } from "@/components/experiment-card";
import { ExperimentFormDialog } from "@/components/experiment-form";
import { Button, KindTag } from "@/components/ui";
import { fmtInr, fmtInt } from "@/lib/format";

export const metadata = { title: "Experiments" };

export default async function ExperimentsPage() {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const [exps, camps, team, options] = await Promise.all([listExperiments(), getCampaignMetrics({ asOf: ctx.asOf }), listTeam(), getOptions()]);
  const { ranked, portfolio } = rankExperiments(exps);
  const perf = await Promise.all(ranked.map((e) => getExperimentPerformance(e.id, ctx.asOf)));
  const maxIce = Math.max(1, ...ranked.map((e) => e.ice));
  const baseline = (ids: string[]): Baseline | null => {
    const rows = camps.filter((c) => ids.includes(c.campaign_id));
    if (!rows.length) return null;
    const t = portfolioTotals(rows);
    return { names: rows.map((r) => r.campaign_name), spend: t.spend, registrants: t.registrants, attendees: t.attendees, cpr: t.cost_per_registration, cpa: t.cost_per_attendee, show: t.registration_to_attendance, clickToStart: t.click_to_start };
  };
  const invest = ranked.filter((e) => e.decision === "double_down" || e.decision === "invest");
  const cut = ranked.filter((e) => e.decision === "reduce" || e.decision === "reject");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Experiments" sub="Five starting growth hypotheses, ranked by a transparent ICE score and checked against CampusFest 2025 channel evidence. Contributions are planning estimates, not results."
        actions={<ExperimentFormDialog team={[...team]} campaigns={options.campaigns} trigger={<Button variant="primary"><Plus className="h-4 w-4" /> New experiment</Button>} />}
        stats={[["Ideas", String(ranked.length)], ["Funded (not rejected)", String(portfolio.funded_count)], ["Gross est. attendees", `+${fmtInt(portfolio.gross_attendees)}`], ["Overlap discount", `−${fmtInt(portfolio.overlap_discount_attendees)}`], ["Net est. attendees", `+${fmtInt(portfolio.net_attendees)}`], ["Funded budget", fmtInr(portfolio.budget)]]} />

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="panel p-4 lg:col-span-1">
          <div className="text-[13.5px] font-semibold">How ideas are scored</div>
          <p className="mt-1.5 text-[12.5px] leading-snug text-ink-2"><b>ICE = Impact × Confidence × Ease</b>, each scored 1–10 (maximum 1,000). The product rewards ideas that do well on all three and punishes any single weakness.</p>
          <ul className="mt-2 space-y-1 text-[12.5px] text-ink-2">
            <li><b>Impact:</b> plausible incremental verified attendees at our scale.</li>
            <li><b>Confidence:</b> strength of the 2025 channel evidence (cost per verified attendee, show-up rate) and how testable the idea is.</li>
            <li><b>Ease:</b> time, people and dependencies needed to launch before the festival.</li>
          </ul>
          <p className="mt-2 text-[12px] text-ink-3">Overlap: each idea’s estimate is discounted by the share of its people a higher-ranked idea would also reach, so contributions are never simply summed.</p>
        </div>
        <div className="panel p-4">
          <div className="flex items-center justify-between"><span className="text-[13.5px] font-semibold">Where we double down</span><KindTag kind="assumption" /></div>
          <ul className="mt-2 space-y-2 text-[12.5px]">
            {invest.map((e) => <li key={e.id} className="flex items-baseline justify-between gap-3"><span><span className="mono mr-1.5 text-ink-3">#{e.rank}</span>{e.title}</span><span className="mono whitespace-nowrap">+{fmtInt(e.net_attendees)} · {fmtInr(e.budget_inr)}</span></li>)}
          </ul>
          <p className="mt-3 text-[12px] text-ink-3">These channels have the strongest 2025 show-up rates and lowest cost per verified attendee, and they recruit people who arrive with peers.</p>
        </div>
        <div className="panel p-4">
          <div className="text-[13.5px] font-semibold">What we reduce or reject</div>
          <ul className="mt-2 space-y-2 text-[12.5px]">
            {cut.map((e) => <li key={e.id} className="flex items-baseline justify-between gap-3"><span><span className="mono mr-1.5 text-ink-3">#{e.rank}</span>{e.title}</span><span className="mono whitespace-nowrap text-ink-3">{e.decision === "reject" ? "excluded" : `+${fmtInt(e.net_attendees)}`}</span></li>)}
          </ul>
          <p className="mt-3 text-[12px] text-ink-3">Paid volume moves to retargeting people already identified, with a holdout. Creator content runs only as a capped, pay-on-admission pilot, outside the funded portfolio.</p>
        </div>
      </section>

      <div className="flex flex-col gap-3">
        {ranked.map((e, i) => {
          const p = perf[i];
          const def = e.kpi_metric ? KPI_METRICS[e.kpi_metric] : null;
          return <ExperimentCard key={e.id} e={e} baseline={baseline(e.baseline_channel_ids)} team={[...team]} campaigns={options.campaigns} today={ctx.today} maxIce={maxIce}
            verdict={{ verdict: p?.verdict ?? "no_kpi", text: p?.verdict_text ?? "", kpiLabel: def?.label ?? null, baselineValue: p?.baseline?.kpi_value ?? null, unit: def?.unit ?? null }} />;
        })}
        {ranked.length === 0 && <div className="panel p-6 text-[13px] text-ink-2">No experiments yet. Run <code className="mono">npm run db:seed</code> to load the five starting hypotheses, or add one.</div>}
      </div>
    </div>
  );
}
