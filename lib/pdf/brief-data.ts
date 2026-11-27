import { getScenarioForecast, type ScenarioForecast } from "../analytics/forecast";
import { getCampaignMetrics, portfolioTotals, type CampaignMetrics } from "../analytics/metrics";
import { listExperiments, rankExperiments, type RankedExperiment } from "../analytics/experiments";

export type BriefData = {
  generatedAt: string;
  forecast: ScenarioForecast;
  ranked: RankedExperiment[];
  portfolio: ReturnType<typeof rankExperiments>["portfolio"];
  channels: Record<string, Pick<CampaignMetrics, "campaign_name" | "spend" | "registrants" | "attendees" | "cost_per_attendee" | "registration_to_attendance" | "cost_per_registration">>;
  benchmarkTotals: ReturnType<typeof portfolioTotals>;
};

/** Everything on the three slides comes from the same live calculations the app uses. */
export async function getBriefData(): Promise<BriefData | null> {
  const forecast = await getScenarioForecast();
  if (!forecast) return null;
  const [camps, exps] = await Promise.all([getCampaignMetrics({ asOf: forecast.benchmark.asOf }), listExperiments()]);
  const { ranked, portfolio } = rankExperiments(exps);
  return {
    generatedAt: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }),
    forecast, ranked, portfolio,
    channels: Object.fromEntries(camps.map((c) => [c.campaign_id, { campaign_name: c.campaign_name, spend: c.spend, registrants: c.registrants, attendees: c.attendees, cost_per_attendee: c.cost_per_attendee, registration_to_attendance: c.registration_to_attendance, cost_per_registration: c.cost_per_registration }])),
    benchmarkTotals: portfolioTotals(camps),
  };
}

/** Trim long text at a sentence/word boundary for fixed slide cells. */
export function clip(s: string | null | undefined, max: number): string {
  if (!s) return "—";
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const dot = cut.lastIndexOf(". ");
  if (dot > max * 0.6) return cut.slice(0, dot + 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:]$/, "") + "…";
}
