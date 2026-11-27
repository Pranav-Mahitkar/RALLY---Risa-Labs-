import Link from "next/link";
import { getAppContext } from "@/lib/server/context";
import { getBriefData } from "@/lib/pdf/brief-data";
import { PageHeader } from "@/components/page-header";
import { StrategyControls } from "@/components/strategy-controls";
import { KindTag } from "@/components/ui";
import { fmtInr, fmtInt, fmtPct } from "@/lib/format";

export const metadata = { title: "Strategy Brief" };

export default async function StrategyPage() {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const d = await getBriefData();
  if (!d) return <p className="text-[13px]">Scenario not available. Seed the database first.</p>;
  const f = d.forecast;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Strategy Brief" sub="The three-slide growth strategy for the assignment. It is generated server-side from the same calculations, experiments and assumptions as the rest of RALLY, so edit those and the deck follows."
        stats={[["2025 observed", fmtInt(f.benchmark.attendees)], ["Base case", fmtInt(f.base.attendees)], ["Stretch target", fmtInt(f.stretch.attendees)], ["Stretch budget", fmtInr(f.stretch.budget)], ["Funded ideas", String(d.portfolio.funded_count)], ["Capacity", f.scenario.venue_capacity_unique ? fmtInt(f.scenario.venue_capacity_unique) : "not set"]]} />
      <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <section className="panel p-4 text-[12.5px]">
            <div className="text-[13.5px] font-semibold">What’s on each slide</div>
            <ol className="mt-2 space-y-2.5">
              <li><b>1 · How high can you aim?</b> {f.scenario.city} justification (sourced), audiences, funnel model, base vs stretch, conversion and cost assumptions, capacity.</li>
              <li><b>2 · Where will you place your bets?</b> Five ICE-ranked ideas with rationale, estimates, budget, resources, timeline, tests and KPIs, plus explicit double-down and reject calls.</li>
              <li><b>3 · How will you know what’s working?</b> Critical variables, leading indicators, scale and stop thresholds, risks, corrective actions, and how the dashboard and AI support decisions.</li>
            </ol>
          </section>
          <section className="panel p-4 text-[12.5px]">
            <div className="flex items-center justify-between"><span className="text-[13.5px] font-semibold">Edit the inputs</span><KindTag kind="assumption" /></div>
            <ul className="mt-2 space-y-1.5 text-ink-2">
              <li><Link href="/data?tab=scenario" className="link">Scenario & forecast</Link>: budget, capacity, overrides, audiences, city sources</li>
              <li><Link href="/experiments" className="link">Experiments</Link>: ICE scores, estimates, overlap, thresholds, decisions</li>
              <li><Link href="/data?tab=targets" className="link">Targets</Link> and <Link href="/data?tab=edit" className="link">source data edits</Link> change the observed benchmark</li>
            </ul>
            <p className="mt-2 text-ink-3">Observed rates come from the full 2025 history: show-up {fmtPct(f.benchmark.show_rate)}, cost per registration {fmtInr(f.benchmark.cost_per_registration, { decimals: true })}.</p>
          </section>
        </div>
        <StrategyControls presenter={f.scenario.presenter_name} city={f.scenario.city} festival={f.scenario.festival_name} />
      </div>
    </div>
  );
}
