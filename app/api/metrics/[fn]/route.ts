import { handle, json } from "@/lib/server/api";
import { asOfFromRequest } from "@/lib/server/context";
import * as M from "@/lib/analytics/metrics";
import { getDataQualityReport } from "@/lib/analytics/quality";
import { getInsights } from "@/lib/analytics/insights";
import { getScenarioForecast } from "@/lib/analytics/forecast";
import { getExperimentPerformance } from "@/lib/analytics/experiments";

type P = { params: Promise<{ fn: string }> };

/** Read-only access to the same deterministic metric functions the dashboard and AI use. ?asOf=YYYY-MM-DD */
export async function GET(req: Request, { params }: P) {
  return handle(async () => {
    const asOf = await asOfFromRequest(req);
    const u = new URL(req.url).searchParams;
    const fns: Record<string, () => Promise<unknown>> = {
      snapshot: () => M.getGrowthSnapshot(asOf),
      funnel: () => M.getFunnelMetrics(asOf),
      campaigns: () => M.compareCampaigns({ sortBy: (u.get("sort") as M.CompareFilters["sortBy"]) ?? undefined }, asOf),
      campaign: () => M.getCampaignMetrics({ asOf, campaignIds: [u.get("id") ?? ""] }),
      budget: () => M.getBudgetPerformance(asOf),
      status: () => M.getRegistrationStatusBreakdown(asOf),
      underperforming: () => M.getUnderperformingCampaigns(asOf),
      trend: () => M.getDailyTrend(asOf, u.get("campaign")),
      targets: () => M.getTargetHistory(),
      quality: () => getDataQualityReport(asOf),
      insights: () => getInsights(asOf),
      forecast: () => getScenarioForecast(),
      experiment: () => getExperimentPerformance(u.get("id") ?? "", asOf),
    };
    const f = fns[(await params).fn];
    if (!f) return json({ error: `Unknown metric function. Available: ${Object.keys(fns).join(", ")}` }, 404);
    return json({ asOf, data: await f() });
  });
}
