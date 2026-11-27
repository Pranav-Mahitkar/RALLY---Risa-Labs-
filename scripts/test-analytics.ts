import "./_env";
import { readFileSync } from "node:fs";
import { getSql } from "../lib/db";
import { getCoreCounts, getCampaignMetrics, getFunnelMetrics, getGrowthSnapshot, getRegistrationStatusBreakdown, getDailyTrend, getBudgetPerformance } from "../lib/analytics/metrics";
import { makeSnapshot } from "../lib/analytics/snapshot";

/**
 * Verifies the metric layer against ground truth computed independently in
 * Python straight from the workbook (scripts/ground-truth.json), then checks
 * snapshot leakage and that mutations flow through to analytics.
 */
let failures = 0;
const eq = (label: string, actual: unknown, expected: unknown) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}: ${JSON.stringify(actual)}${ok ? "" : ` (expected ${JSON.stringify(expected)})`}`);
};

async function main() {
  const gt = JSON.parse(readFileSync("scripts/ground-truth.json", "utf8")) as Record<string, { identified: number; registrants: number; confirmed: number; attendees: number; spend: number; campaigns: Record<string, [number, number, number]> }>;
  for (const [asOf, g] of Object.entries(gt)) {
    const c = await getCoreCounts(makeSnapshot(asOf));
    eq(`${asOf} identified external`, c.identified, g.identified);
    eq(`${asOf} external registrants`, c.registrants, g.registrants);
    eq(`${asOf} confirmed registrants`, c.confirmed, g.confirmed);
    eq(`${asOf} verified external attendees`, c.attendees, g.attendees);
    eq(`${asOf} net spend`, c.spend, g.spend);
    const camps = await getCampaignMetrics({ asOf });
    for (const [cid, [sp, rg, at]] of Object.entries(g.campaigns)) {
      const m = camps.find((x) => x.campaign_id === cid)!;
      eq(`${asOf} ${cid} spend/registrants/attendees`, [m.spend, m.registrants, m.attendees], [sp, rg, at]);
    }
  }
  // Leakage: no attendance before the event, no future spend
  const pre = await getCoreCounts(makeSnapshot("2025-04-11"));
  eq("no verified attendance before event day", pre.attendees, 0);
  const trend = await getDailyTrend("2025-04-20");
  const last = trend[trend.length - 1];
  const core = await getCoreCounts(makeSnapshot("2025-04-20"));
  eq("trend cumulative registrants = KPI", last.cum_registrants, core.registrants);
  eq("trend cumulative attendees = KPI", last.cum_attendees, core.attendees);
  eq("trend cumulative spend = KPI", last.cum_spend, core.spend);
  eq("trend cumulative identified = KPI", last.cum_identified, core.identified);
  const snap = await getGrowthSnapshot("2025-03-01");
  eq("target version effective on 2025-03-01", snap.targets?.target_version, "Attendee launch plan");
  const snap2 = await getGrowthSnapshot("2025-03-15");
  eq("target version effective on 2025-03-15", snap2.targets?.target_version, "Attendee revised plan");
  const st = await getRegistrationStatusBreakdown("2025-04-20");
  eq("status breakdown people sum ≥ distinct people", st.rows.reduce((a, r) => a + r.registrations, 0), st.total_registrations);
  const f = await getFunnelMetrics("2025-04-20");
  eq("funnel registrants→attendees numerator excludes walk-ins", f.steps[4].numerator, 2050 - 125);

  // Mutation flows through analytics
  const sql = getSql();
  const before = (await getBudgetPerformance("2025-04-20")).spent;
  await sql`insert into marketing_daily (activity_id, campaign_id, activity_date, marketing_spend_inr, origin) values ('TEST-MUT-1','C02','2025-04-01', 12345, 'app')`;
  const after = (await getBudgetPerformance("2025-04-20")).spent;
  const earlier = (await getBudgetPerformance("2025-03-31")).spent;
  await sql`delete from marketing_daily where activity_id = 'TEST-MUT-1'`;
  eq("added spend appears in later snapshot", after - before, 12345);
  eq("added spend absent from earlier snapshot", earlier, (await getBudgetPerformance("2025-03-31")).spent);

  await sql.end();
  console.log(failures ? `\n${failures} FAILED` : "\nAll analytics checks passed");
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
