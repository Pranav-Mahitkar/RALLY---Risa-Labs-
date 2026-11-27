import { getSql } from "../db";
import { getCampaignMetrics, portfolioTotals, type CampaignMetrics } from "./metrics";
import { todayIST, daysBetween } from "./snapshot";

export type Experiment = {
  id: string;
  slug: string | null;
  title: string;
  description: string;
  rationale: string;
  linked_campaign_id: string | null;
  linked_campaign_name: string | null;
  baseline_channel_ids: string[];
  impact: number;
  confidence: number;
  ease: number;
  impact_note: string | null;
  confidence_note: string | null;
  ease_note: string | null;
  est_incremental_registrations: number;
  est_incremental_attendees: number;
  overlap_pct: number;
  estimate_basis: string | null;
  budget_inr: number;
  resources: string | null;
  timeline: string | null;
  start_date: string | null;
  end_date: string | null;
  owner_id: string | null;
  owner_name: string | null;
  test_design: string | null;
  primary_kpi: string | null;
  kpi_metric: KpiMetric | null;
  kpi_direction: "higher" | "lower";
  success_value: number | null;
  failure_value: number | null;
  secondary_kpis: string[];
  risks: string | null;
  success_threshold: string | null;
  failure_threshold: string | null;
  critical_variable: string | null;
  corrective_action: string | null;
  status: string;
  decision: "double_down" | "invest" | "test" | "reduce" | "reject";
  priority_override: number | null;
  task_count: number;
  open_task_count: number;
  updated_at: string;
};

export type KpiMetric =
  | "registration_to_attendance_rate" | "cost_per_registration" | "cost_per_verified_attendee"
  | "click_to_start_rate" | "start_to_registration_rate" | "registrations" | "verified_attendees";

export const KPI_METRICS: Record<KpiMetric, { label: string; unit: "pct" | "inr" | "count"; pick: (m: ReturnType<typeof portfolioTotals>) => number | null }> = {
  registration_to_attendance_rate: { label: "Registration → verified attendance rate", unit: "pct", pick: (m) => m.registration_to_attendance },
  cost_per_registration: { label: "Cost per registration", unit: "inr", pick: (m) => m.cost_per_registration },
  cost_per_verified_attendee: { label: "Cost per verified attendee", unit: "inr", pick: (m) => m.cost_per_attendee },
  click_to_start_rate: { label: "Click → registration-start rate", unit: "pct", pick: (m) => m.click_to_start },
  start_to_registration_rate: { label: "Identified starter → registration rate", unit: "pct", pick: (m) => m.starter_to_registrant },
  registrations: { label: "Registrations", unit: "count", pick: (m) => m.registrants },
  verified_attendees: { label: "Verified attendees", unit: "count", pick: (m) => m.attendees },
};

export const DECISION_LABEL: Record<Experiment["decision"], string> = {
  double_down: "Double down", invest: "Invest", test: "Test small", reduce: "Reduce", reject: "Reject",
};

/** ICE = Impact × Confidence × Ease, each scored 1–10 (max 1,000). */
export const iceScore = (e: Pick<Experiment, "impact" | "confidence" | "ease">) => e.impact * e.confidence * e.ease;

export async function listExperiments(): Promise<Experiment[]> {
  const sql = getSql();
  return sql<Experiment[]>`
    select e.id, e.slug, e.title, e.description, e.rationale, e.linked_campaign_id, c.campaign_name as linked_campaign_name,
      e.baseline_channel_ids, e.impact::int, e.confidence::int, e.ease::int, e.impact_note, e.confidence_note, e.ease_note,
      e.est_incremental_registrations, e.est_incremental_attendees, e.overlap_pct::float8 as overlap_pct, e.estimate_basis,
      e.budget_inr::float8 as budget_inr, e.resources, e.timeline, e.start_date::text, e.end_date::text, e.owner_id, tm.owner_name,
      e.test_design, e.primary_kpi, e.kpi_metric, e.kpi_direction, e.success_value::float8 as success_value, e.failure_value::float8 as failure_value,
      e.secondary_kpis, e.risks, e.success_threshold, e.failure_threshold, e.critical_variable, e.corrective_action, e.status, e.decision, e.priority_override,
      (select count(*) from tasks t where t.experiment_id = e.id)::int as task_count,
      (select count(*) from tasks t where t.experiment_id = e.id and t.status <> 'completed')::int as open_task_count,
      e.updated_at::text
    from experiments e left join campaigns c on c.campaign_id = e.linked_campaign_id
      left join team_members tm on tm.owner_id = e.owner_id
    order by e.created_at`;
}

export type RankedExperiment = Experiment & { ice: number; rank: number; net_registrations: number; net_attendees: number; cost_per_net_attendee: number | null };

/** Rank by ICE (or manual priority override), then compute overlap-adjusted contribution. */
export function rankExperiments(list: Experiment[]) {
  const ranked = [...list]
    .map((e) => ({ ...e, ice: iceScore(e) }))
    .sort((a, b) => {
      const ao = a.priority_override ?? Infinity, bo = b.priority_override ?? Infinity;
      if (ao !== bo) return ao - bo;
      return b.ice - a.ice;
    })
    .map((e, i): RankedExperiment => {
      const keep = 1 - e.overlap_pct / 100;
      const net_attendees = Math.round(e.est_incremental_attendees * keep);
      return {
        ...e, rank: i + 1,
        net_registrations: Math.round(e.est_incremental_registrations * keep),
        net_attendees,
        cost_per_net_attendee: net_attendees > 0 ? e.budget_inr / net_attendees : null,
      };
    });
  const funded = ranked.filter((e) => e.decision !== "reject" && e.status !== "rejected");
  const sum = (arr: RankedExperiment[], k: "est_incremental_registrations" | "est_incremental_attendees" | "net_registrations" | "net_attendees" | "budget_inr") => arr.reduce((a, e) => a + e[k], 0);
  return {
    ranked,
    portfolio: {
      funded_count: funded.length,
      gross_registrations: sum(funded, "est_incremental_registrations"),
      gross_attendees: sum(funded, "est_incremental_attendees"),
      net_registrations: sum(funded, "net_registrations"),
      net_attendees: sum(funded, "net_attendees"),
      budget: sum(funded, "budget_inr"),
      overlap_discount_attendees: sum(funded, "est_incremental_attendees") - sum(funded, "net_attendees"),
      method: "Net contribution = estimated incremental × (1 − overlap %). Overlap is the share of an idea's estimated people that a higher-ranked idea is also expected to reach. Rejected ideas are excluded from the portfolio.",
    },
  };
}

export type ExperimentEvaluation = {
  experiment: Experiment;
  ice: number;
  baseline: { campaigns: CampaignMetrics[]; totals: ReturnType<typeof portfolioTotals>; asOf: string; kpi_value: number | null } | null;
  window: { from: string; to: string; state: "not_scheduled" | "not_started" | "no_results" | "has_results"; days_until_start: number | null; totals: ReturnType<typeof portfolioTotals> | null; kpi_value: number | null };
  verdict: "not_started" | "no_results" | "meeting_success" | "below_failure" | "between_thresholds" | "no_kpi";
  verdict_text: string;
};

/**
 * Experiment monitoring. Results only come from records inside the experiment
 * window for its linked campaign — the historical baseline is shown separately
 * as evidence and is never presented as an experiment result.
 */
export async function getExperimentPerformance(id: string, baselineAsOf: string): Promise<ExperimentEvaluation | null> {
  const list = await listExperiments();
  const e = list.find((x) => x.id === id || x.slug === id);
  if (!e) return null;
  const metricDef = e.kpi_metric ? KPI_METRICS[e.kpi_metric] : null;

  let baseline: ExperimentEvaluation["baseline"] = null;
  if (e.baseline_channel_ids.length) {
    const campaigns = await getCampaignMetrics({ asOf: baselineAsOf, campaignIds: e.baseline_channel_ids });
    const totals = portfolioTotals(campaigns);
    baseline = { campaigns, totals, asOf: baselineAsOf, kpi_value: metricDef ? metricDef.pick(totals) : null };
  }

  const today = todayIST();
  let window: ExperimentEvaluation["window"];
  if (!e.start_date || !e.linked_campaign_id) {
    window = { from: e.start_date ?? "", to: e.end_date ?? "", state: "not_scheduled", days_until_start: null, totals: null, kpi_value: null };
  } else if (e.start_date > today) {
    window = { from: e.start_date, to: e.end_date ?? "", state: "not_started", days_until_start: daysBetween(today, e.start_date), totals: null, kpi_value: null };
  } else {
    const to = e.end_date && e.end_date < today ? e.end_date : today;
    const campaigns = await getCampaignMetrics({ asOf: to, from: e.start_date, campaignIds: [e.linked_campaign_id] });
    const totals = portfolioTotals(campaigns);
    const has = totals.spend !== 0 || totals.registrants > 0 || totals.clicks > 0;
    window = { from: e.start_date, to, state: has ? "has_results" : "no_results", days_until_start: null, totals: has ? totals : null, kpi_value: has && metricDef ? metricDef.pick(totals) : null };
  }

  let verdict: ExperimentEvaluation["verdict"];
  let verdict_text: string;
  if (!metricDef || e.success_value == null || e.failure_value == null) { verdict = "no_kpi"; verdict_text = "No numeric KPI thresholds set."; }
  else if (window.state === "not_started" || window.state === "not_scheduled") { verdict = "not_started"; verdict_text = window.state === "not_started" ? `Starts in ${window.days_until_start} days — no results yet.` : "Not scheduled — set dates and a linked campaign to monitor results."; }
  else if (window.kpi_value == null) { verdict = "no_results"; verdict_text = "Window is open but no activity is recorded for the linked campaign yet."; }
  else {
    const v = window.kpi_value;
    const better = (a: number, b: number) => (e.kpi_direction === "higher" ? a >= b : a <= b);
    if (better(v, e.success_value)) { verdict = "meeting_success"; verdict_text = "Meeting the success threshold."; }
    else if (!better(v, e.failure_value) || v === e.failure_value) { verdict = "below_failure"; verdict_text = "Crossed the failure threshold."; }
    else { verdict = "between_thresholds"; verdict_text = "Between the failure and success thresholds."; }
  }
  return { experiment: e, ice: iceScore(e), baseline, window, verdict, verdict_text };
}
