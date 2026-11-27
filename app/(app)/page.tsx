import Link from "next/link";
import { getAppContext } from "@/lib/server/context";
import { getOptions } from "@/lib/server/options";
import { getBudgetPerformance, getCampaignMetrics, getDailyTrend, getFunnelMetrics, getGrowthSnapshot, getRegistrationStatusBreakdown, portfolioTotals } from "@/lib/analytics/metrics";
import { getInsights } from "@/lib/analytics/insights";
import { listExperiments, rankExperiments, DECISION_LABEL } from "@/lib/analytics/experiments";
import { Funnel, KpiGrid, Turnstile } from "@/components/overview";
import { AttentionList } from "@/components/attention";
import { CampaignTable } from "@/components/campaign-table";
import { AttendanceChart, CampaignComparisonChart, DailyAcquisitionChart, SpendChart, TargetProgressChart } from "@/components/charts";
import { Badge, KindTag } from "@/components/ui";
import { fmtInr, fmtInt, fmtPct } from "@/lib/format";
import { cn } from "@/lib/cn";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const asOf = ctx.asOf;
  const [snap, funnel, camps, trend, status, insights, budget, exps, options] = await Promise.all([
    getGrowthSnapshot(asOf), getFunnelMetrics(asOf), getCampaignMetrics({ asOf }), getDailyTrend(asOf), getRegistrationStatusBreakdown(asOf),
    getInsights(asOf), getBudgetPerformance(asOf), listExperiments(), getOptions(),
  ]);
  const tot = portfolioTotals(camps.filter((c) => c.spend > 0 || c.registrants > 0));
  const { ranked, portfolio } = rankExperiments(exps);
  const statusColors: Record<string, string> = { confirmed: "#6e8f00", interested: "#2e72c9", waitlisted: "#e9a23b", cancelled: "#f2593a", "no status yet": "#9a9b91" };
  const totalStatus = status.rows.reduce((a, r) => a + r.registrations, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <Turnstile snap={snap} />
        <section className="panel flex flex-col" aria-label="What needs attention">
          <div className="panel-head"><h2 className="panel-title">What needs attention?</h2><span className="meta">{insights.length} findings · rule-based</span></div>
          <div className="max-h-[440px] flex-1 overflow-y-auto"><AttentionList insights={insights} options={options} limit={6} /></div>
        </section>
      </div>

      <KpiGrid kpis={snap.kpis} />

      <section className="panel" aria-label="Growth funnel">
        <div className="panel-head">
          <h2 className="panel-title">Growth funnel</h2>
          <span className="meta">marketing activity → identified interest → registrations → verified attendance</span>
        </div>
        <div className="p-4"><Funnel f={funnel} /></div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Target vs actual</h2><span className="meta">cumulative · goal steps when the target changes</span></div><div className="p-4"><TargetProgressChart data={trend} start={snap.pacing.startDate} end={snap.pacing.endDate} /></div></section>
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Campaign comparison</h2><span className="meta">attributed · not incremental</span></div><div className="p-4"><CampaignComparisonChart rows={camps} portfolio={{ cost_per_attendee: tot.cost_per_attendee, cost_per_registration: tot.cost_per_registration, registration_to_attendance: tot.registration_to_attendance }} /></div></section>
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Daily acquisition</h2><span className="meta">first appearance per person</span></div><div className="p-4"><DailyAcquisitionChart data={trend} /></div></section>
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Marketing spend</h2><span className="meta">net posted INR, credits negative</span></div><div className="p-4"><SpendChart data={trend} /></div></section>
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Verified attendance</h2><span className="meta">first verified admission per person</span></div><div className="p-4">{snap.event && <AttendanceChart data={trend} eventStart={snap.event.event_start_date} />}</div></section>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Registration status</h2><span className="meta">latest status per external registration</span></div>
          <div className="p-4">
            <div className="flex h-7 w-full overflow-hidden rounded-[3px] bg-sunk" role="img" aria-label="Registration status breakdown">
              {status.rows.map((r) => <div key={r.status} className="h-full border-r-2 border-paper last:border-r-0" style={{ width: `${(r.registrations / Math.max(1, totalStatus)) * 100}%`, background: statusColors[r.status] }} title={`${r.status}: ${r.registrations}`} />)}
            </div>
            <table className="mt-4 w-full text-[12.5px]">
              <thead><tr className="border-b border-rule-2 text-left"><th className="meta pb-1.5 font-normal">Latest status</th><th className="meta pb-1.5 text-right font-normal">Registrations</th><th className="meta pb-1.5 text-right font-normal">Distinct people</th><th className="meta pb-1.5 text-right font-normal">Share</th></tr></thead>
              <tbody>
                {status.rows.map((r) => (
                  <tr key={r.status} className="border-b border-rule">
                    <td className="py-2"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-[2px] align-middle" style={{ background: statusColors[r.status] }} />{r.status[0].toUpperCase() + r.status.slice(1)}</td>
                    <td className="mono py-2 text-right">{fmtInt(r.registrations)}</td><td className="mono py-2 text-right">{fmtInt(r.people)}</td><td className="mono py-2 text-right">{fmtPct(r.registrations / Math.max(1, totalStatus))}</td>
                  </tr>
                ))}
                {status.rows.length === 0 && <tr><td colSpan={4} className="py-4 text-ink-3">No registrations by this date.</td></tr>}
              </tbody>
            </table>
            <p className="mt-2 text-[11.5px] text-ink-3">{fmtInt(status.total_registrations)} registrations from {fmtInt(status.distinct_people)} distinct external people. New status versions update a registration; they never add people.</p>
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Budget pacing</h2><span className="meta">{budget.target_version ?? "no budget in effect"}</span></div>
          <dl className="grid grid-cols-2 gap-px bg-rule sm:grid-cols-4">
            {[
              ["Approved", fmtInr(budget.budget)], ["Spent (net)", fmtInr(budget.spent)], ["Remaining", fmtInr(budget.remaining)], ["Used", fmtPct(budget.used_share)],
              ["Last 7 days", fmtInr(budget.spend_last_7)], ["14-day run-rate", `${fmtInr(budget.daily_run_rate_14)}/day`], ["Projected at campaign end", fmtInr(budget.projected_total)], ["Vendor credits", fmtInr(budget.credits_total)],
            ].map(([k, v]) => <div key={k} className="bg-paper p-3"><dt className="text-[11.5px] text-ink-3">{k}</dt><dd className="mono mt-0.5 text-[15px] font-medium">{v}</dd></div>)}
          </dl>
          <p className="px-4 py-2.5 text-[11.5px] text-ink-3">Projection = net spend + 14-day average daily spend × {budget.days_to_campaign_end} days to the planned campaign end. {budget.campaigns_without_budget} campaign(s) have no allocation; set one in Campaigns to enable budget-limit alerts.</p>
        </section>
        <section className="panel">
          <div className="panel-head"><h2 className="panel-title">Experiment monitor</h2><Link href="/experiments" className="meta link">open portfolio</Link></div>
          <ul className="divide-y divide-rule">
            {ranked.map((e) => (
              <li key={e.id} className="flex items-center gap-3 px-4 py-2">
                <span className="mono w-5 text-[12px] text-ink-3">{e.rank}</span>
                <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{e.title}</div><div className="meta">ICE {e.ice} · net +{fmtInt(e.net_attendees)} attendees (est.) · {e.status}</div></div>
                <Badge tone={e.decision === "double_down" ? "lime" : e.decision === "reject" ? "coral" : e.decision === "reduce" ? "amber" : "neutral"}>{DECISION_LABEL[e.decision]}</Badge>
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between gap-2 border-t border-rule px-4 py-2.5 text-[12px]">
            <span className="text-ink-2">Funded portfolio: <span className="mono font-medium text-ink">+{fmtInt(portfolio.net_attendees)}</span> net attendees for <span className="mono font-medium text-ink">{fmtInr(portfolio.budget)}</span></span>
            <KindTag kind="assumption" />
          </div>
        </section>
      </div>

      <section className="panel" aria-label="Campaign performance">
        <div className="panel-head">
          <h2 className="panel-title">Campaign performance</h2>
          <div className="flex items-center gap-2"><span className="meta hidden sm:inline">click a campaign for detail</span><Link href="/campaigns" className={cn("meta link")}>manage campaigns</Link></div>
        </div>
        <CampaignTable rows={camps} />
        <p className="px-4 py-2.5 text-[11.5px] text-ink-3">
          Event counts (impressions, clicks, sessions, registration starts) are anonymous. People columns are distinct external person IDs linked to the campaign by a recorded source relationship (first touch, registration source or check-in source). That shows attribution, not incremental impact. The lowest and highest cost per verified attendee are highlighted.
        </p>
      </section>
    </div>
  );
}
