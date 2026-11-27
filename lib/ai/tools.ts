import { z } from "zod";
import { getSql } from "../db";
import {
  compareCampaigns, getBudgetPerformance, getCampaignMetrics, getDailyTrend, getFunnelMetrics, getGrowthSnapshot,
  getRegistrationStatusBreakdown, getTargetHistory, getUnderperformingCampaigns, getEffectiveTargets, type CampaignMetrics,
} from "../analytics/metrics";
import { getDataQualityReport } from "../analytics/quality";
import { getExperimentPerformance, listExperiments, rankExperiments, KPI_METRICS } from "../analytics/experiments";
import { getScenarioForecast } from "../analytics/forecast";
import { getInsights } from "../analytics/insights";
import { DateStr, getEventMeta, makeSnapshot, todayIST, addDays } from "../analytics/snapshot";
import { listTasks, listTeam } from "../repo";
import { evaluate } from "./calc";
import { createPendingAction, type PendingAction } from "./actions";
import { TaskInput, CAMPAIGN_STATUSES, EXPERIMENT_STATUSES } from "../schemas";

/**
 * The controlled tool set the Gemini analyst may call. Every numeric answer is
 * computed here by the shared analytics layer — the model never calculates
 * metrics itself. Read tools are side-effect free. "propose_*" tools only
 * create a pending action; nothing changes until the user confirms.
 */

export type ToolContext = { asOf: string; conversationId: string | null; proposed: PendingAction[] };
type Tool = { name: string; description: string; parameters: Record<string, unknown>; run: (args: Record<string, unknown>, ctx: ToolContext) => Promise<unknown> };

const r2 = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 100) / 100);
const r4 = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10000) / 10000);
const asOfArg = { type: "string", description: "Snapshot date YYYY-MM-DD (end of day, Asia/Kolkata). Omit to use the user's currently selected snapshot." };

function pickAsOf(args: Record<string, unknown>, ctx: ToolContext, key = "as_of") {
  const v = args[key];
  if (typeof v === "string" && DateStr.safeParse(v).success) return v;
  return ctx.asOf;
}

async function resolveCampaign(ref: unknown): Promise<{ campaign_id: string; campaign_name: string; owner_id: string | null } | null> {
  if (typeof ref !== "string" || !ref.trim()) return null;
  const sql = getSql();
  const q = ref.trim();
  const rows = await sql<{ campaign_id: string; campaign_name: string; owner_id: string | null }[]>`
    select campaign_id, campaign_name, owner_id from campaigns
    where lower(campaign_id) = lower(${q}) or lower(campaign_name) = lower(${q})
       or lower(campaign_name) like lower(${`%${q}%`}) or lower(channel) = lower(${q})
    order by (lower(campaign_id) = lower(${q}) or lower(campaign_name) = lower(${q})) desc, campaign_id limit 2`;
  return rows[0] ?? null;
}
async function resolveExperiment(ref: unknown) {
  if (typeof ref !== "string" || !ref.trim()) return null;
  const list = await listExperiments();
  const q = ref.trim().toLowerCase();
  return list.find((e) => e.id === ref || e.slug === q || e.title.toLowerCase() === q) ?? list.find((e) => e.title.toLowerCase().includes(q)) ?? null;
}
async function resolveOwner(ref: unknown) {
  if (typeof ref !== "string" || !ref.trim()) return null;
  const team = await listTeam();
  const q = ref.trim().toLowerCase();
  return team.find((t) => t.owner_id.toLowerCase() === q || t.owner_name.toLowerCase() === q) ?? team.find((t) => t.owner_name.toLowerCase().includes(q)) ?? null;
}

function compactCampaign(c: CampaignMetrics) {
  return {
    campaign_id: c.campaign_id, campaign_name: c.campaign_name, channel: c.channel, owner: c.owner_name, owner_id: c.owner_id, status: c.status, schedule_phase: c.phase,
    planned: `${c.planned_start ?? "?"} → ${c.planned_end ?? "?"}`, budget_allocation_inr: c.budget_inr,
    anonymous_activity: { impressions: c.impressions, clicks: c.clicks, reported_reach_summed_not_unique: c.reported_reach, landing_page_sessions: c.sessions, registration_starts_events: c.registration_starts },
    spend_net_inr: c.spend, vendor_credits_inr: c.credits,
    attributed_people: { identified_first_touch: c.identified, identified_registration_starters: c.identified_starters, registrants: c.registrants, confirmed: c.confirmed, cancelled: c.cancelled, waitlisted: c.waitlisted, verified_attendees: c.attendees },
    rates: {
      ctr: r4(c.ctr), click_to_start_events: r4(c.click_to_start), session_to_start_events: r4(c.session_to_start),
      identified_starter_to_registrant: r4(c.starter_to_registrant), identified_to_registrant: r4(c.identified_to_registrant), registration_to_verified_attendance: r4(c.registration_to_attendance),
    },
    cost_per_registration_inr: r2(c.cost_per_registration), cost_per_verified_attendee_inr: r2(c.cost_per_attendee), budget_used_share: r4(c.budget_used),
  };
}

const ATTRIBUTION_NOTE = "Attributed counts are recorded source relationships (first-touch for identified people, registration source for registrants, check-in source for attendees). They do not prove incremental causal impact.";

export const TOOLS: Tool[] = [
  {
    name: "get_growth_snapshot",
    description: "Headline KPIs at a snapshot: verified external attendees, registrants, identified external people, confirmed/active registrants, walk-ins, net spend, budget and the effective target version, each with target, progress, gap and the value 7 days earlier. Start here for 'are we on track' questions.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => {
      const s = await getGrowthSnapshot(pickAsOf(a, ctx));
      return {
        as_of: s.snapshot.asOf, snapshot_rule: s.snapshot.label, event: s.event ? { name: s.event.event_name, dates: `${s.event.event_start_date} to ${s.event.event_end_date}`, history: `${s.event.history_start} to ${s.event.history_end}`, fictional: s.event.fictional } : null,
        effective_target_version: s.targets,
        kpis: s.kpis.map((k) => ({ key: k.key, label: k.label, value: r2(k.value), target: k.target, progress: r4(k.progress), gap_vs_target: r2(k.diff), value_7_days_earlier: r2(k.prior7), expected_to_date_linear_pacing: k.expected, definition: k.definition })),
        breakdown: s.counts, pacing_assumption: s.pacing,
      };
    },
  },
  {
    name: "get_funnel_metrics",
    description: "Growth funnel at a snapshot. Anonymous activity (impressions, summed reach, clicks, sessions, registration starts — event counts, not people) is kept separate from people-level stages (identified → registrants → verified attendees). Returns each conversion with explicit numerator and denominator, and the largest people-level drop-off.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => {
      const f = await getFunnelMetrics(pickAsOf(a, ctx));
      return { as_of: f.snapshot.asOf, anonymous_stages: f.anonymous, people_stages: f.people, conversions: f.steps.map((s) => ({ ...s, rate: r4(s.rate) })), largest_people_level_dropoff: f.bottleneck, extras: f.extras };
    },
  },
  {
    name: "get_budget_performance",
    description: "Budget pacing at a snapshot: approved budget (effective target version), net spend incl. vendor credits, remaining, share used, last-7/previous-7 day spend, 14-day run-rate, projection to planned campaign end, linear-pacing expectation, and per-campaign spend vs allocation.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => {
      const b = await getBudgetPerformance(pickAsOf(a, ctx));
      return { ...b, used_share: r4(b.used_share), daily_run_rate_14: r2(b.daily_run_rate_14), projected_total: r2(b.projected_total), projected_variance: r2(b.projected_variance), expected_to_date: r2(b.expected_to_date), pacing_variance: r2(b.pacing_variance), by_campaign: b.by_campaign.map((c) => ({ ...c, share_of_spend: r4(c.share_of_spend), budget_used: r4(c.budget_used) })) };
    },
  },
  {
    name: "compare_campaigns",
    description: "Compare campaigns side by side with anonymous activity, spend, attributed people (identified, registrants, confirmed, verified attendees), conversion rates and cost per registration / per verified attendee, sorted by a chosen metric. Optionally restrict to campaigns or a date window (from_date..as_of). Use for 'most inefficient', 'best', 'compare X and Y', reallocation questions.",
    parameters: {
      type: "object",
      properties: {
        campaigns: { type: "array", items: { type: "string" }, description: "Campaign IDs or names to include. Omit for all." },
        sort_by: { type: "string", enum: ["cost_per_registration", "cost_per_attendee", "registrants", "attendees", "spend", "registration_to_attendance", "click_to_start", "starter_to_registrant", "ctr"] },
        direction: { type: "string", enum: ["asc", "desc"] },
        from_date: { type: "string", description: "Optional window start YYYY-MM-DD (inclusive)." },
        as_of: asOfArg,
      },
    },
    run: async (a, ctx) => {
      let ids: string[] | undefined;
      if (Array.isArray(a.campaigns) && a.campaigns.length) {
        const res = await Promise.all((a.campaigns as string[]).map(resolveCampaign));
        const missing = (a.campaigns as string[]).filter((_, i) => !res[i]);
        if (missing.length) return { error: `Unknown campaign(s): ${missing.join(", ")}. Call compare_campaigns without filters to list all campaigns.` };
        ids = res.map((r) => r!.campaign_id);
      }
      const from = typeof a.from_date === "string" && DateStr.safeParse(a.from_date).success ? a.from_date : null;
      const r = await compareCampaigns({ campaignIds: ids, sortBy: a.sort_by as never, direction: a.direction as never, from }, pickAsOf(a, ctx));
      return {
        as_of: r.snapshot.asOf, window_from: from, sorted_by: r.sortBy, direction: r.direction, attribution_note: ATTRIBUTION_NOTE,
        campaigns: r.campaigns.map(compactCampaign),
        portfolio_of_listed: Object.fromEntries(Object.entries(r.portfolio).map(([k, v]) => [k, typeof v === "number" ? r4(v) : v])),
      };
    },
  },
  {
    name: "get_campaign_performance",
    description: "Deep dive on ONE campaign: full metrics, weekly trend of spend / clicks / registration starts / attributed registrants / attendees, registration status mix, linked tasks and experiments, and its rank vs other campaigns. Accepts a campaign ID (e.g. C03) or name.",
    parameters: { type: "object", properties: { campaign: { type: "string" }, as_of: asOfArg }, required: ["campaign"] },
    run: async (a, ctx) => {
      const c = await resolveCampaign(a.campaign);
      if (!c) return { error: `No campaign matches "${a.campaign}".` };
      const asOf = pickAsOf(a, ctx);
      const [all, trend, tasks, exps] = await Promise.all([getCampaignMetrics({ asOf }), getDailyTrend(asOf, c.campaign_id), listTasks({ campaignId: c.campaign_id }), listExperiments()]);
      const me = all.find((x) => x.campaign_id === c.campaign_id)!;
      const weekly: Record<string, { week_start: string; spend: number; clicks: number; registration_starts_events: number; registrants: number; attendees: number }> = {};
      for (const p of trend) {
        const d = new Date(`${p.day}T00:00:00Z`); const dow = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - dow);
        const wk = d.toISOString().slice(0, 10);
        const w = (weekly[wk] ??= { week_start: wk, spend: 0, clicks: 0, registration_starts_events: 0, registrants: 0, attendees: 0 });
        w.spend += p.spend; w.clicks += p.clicks; w.registration_starts_events += p.starts; w.registrants += p.registrants; w.attendees += p.attendees;
      }
      const rank = (k: keyof CampaignMetrics, asc: boolean) => {
        const vals = all.filter((x) => x[k] != null).sort((x, y) => (asc ? 1 : -1) * ((x[k] as number) - (y[k] as number)));
        const i = vals.findIndex((x) => x.campaign_id === c.campaign_id); return i < 0 ? null : `${i + 1} of ${vals.length}`;
      };
      return {
        as_of: asOf, attribution_note: ATTRIBUTION_NOTE, campaign: compactCampaign(me), target_audience: me.target_audience, objective: me.objective,
        ranks: { cost_per_registration_lowest_first: rank("cost_per_registration", true), cost_per_attendee_lowest_first: rank("cost_per_attendee", true), registration_to_attendance_highest_first: rank("registration_to_attendance", false), click_to_start_highest_first: rank("click_to_start", false) },
        weekly_trend: Object.values(weekly).filter((w) => w.spend || w.clicks || w.registrants || w.attendees),
        tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status, owner: t.owner_name, due: t.due_date, priority: t.priority })),
        experiments: exps.filter((e) => e.linked_campaign_id === c.campaign_id || e.baseline_channel_ids.includes(c.campaign_id)).map((e) => ({ id: e.id, title: e.title, status: e.status, decision: e.decision })),
      };
    },
  },
  {
    name: "get_underperforming_campaigns",
    description: "Rule-based flags for campaigns whose cost per registration / per verified attendee is ≥1.4× the attributed average, whose registration→attendance rate is >10pp below average, or whose click→start rate is <70% of average. Returns the rule, value and benchmark for each flag.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => {
      const r = await getUnderperformingCampaigns(pickAsOf(a, ctx));
      return { as_of: r.snapshot.asOf, attribution_note: ATTRIBUTION_NOTE, portfolio: Object.fromEntries(Object.entries(r.portfolio).map(([k, v]) => [k, typeof v === "number" ? r4(v) : v])), flags: r.flags.map((f) => ({ ...f, value: r4(f.value), benchmark: r4(f.benchmark) })) };
    },
  },
  {
    name: "get_registration_status_breakdown",
    description: "Latest registration status (confirmed / interested / waitlisted / cancelled) per external registration at the snapshot, with registration counts and distinct people.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => getRegistrationStatusBreakdown(pickAsOf(a, ctx)),
  },
  {
    name: "get_trend",
    description: "Time series (daily or weekly) of identified people, registrants, verified attendees, spend, impressions, clicks, sessions and registration starts — portfolio or one campaign — between from_date and as_of. Use to explain performance changes or detect unusual movements.",
    parameters: { type: "object", properties: { campaign: { type: "string", description: "Optional campaign ID or name" }, from_date: { type: "string" }, granularity: { type: "string", enum: ["day", "week"] }, as_of: asOfArg } },
    run: async (a, ctx) => {
      const asOf = pickAsOf(a, ctx);
      let cid: string | null = null;
      if (a.campaign) { const c = await resolveCampaign(a.campaign); if (!c) return { error: `No campaign matches "${a.campaign}".` }; cid = c.campaign_id; }
      const pts = await getDailyTrend(asOf, cid);
      const from = typeof a.from_date === "string" && DateStr.safeParse(a.from_date).success ? a.from_date : null;
      const sel = pts.filter((p) => !from || p.day >= from).map(({ goal_identified, goal_registrants, goal_attendees, budget, ...p }) => (void goal_identified, void goal_registrants, void goal_attendees, void budget, p));
      if ((a.granularity ?? (sel.length > 45 ? "week" : "day")) === "day") return { as_of: asOf, campaign_id: cid, granularity: "day", points: sel };
      const weeks: Record<string, Record<string, number | string>> = {};
      for (const p of sel) {
        const d = new Date(`${p.day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        const k = d.toISOString().slice(0, 10);
        const w = (weeks[k] ??= { week_start: k, identified: 0, registrants: 0, attendees: 0, spend: 0, impressions: 0, clicks: 0, sessions: 0, starts: 0 });
        for (const f of ["identified", "registrants", "attendees", "spend", "impressions", "clicks", "sessions", "starts"] as const) (w[f] as number) += p[f];
      }
      return { as_of: asOf, campaign_id: cid, granularity: "week", points: Object.values(weeks) };
    },
  },
  {
    name: "list_experiments",
    description: "The growth strategy portfolio: every experiment with ICE scores (Impact × Confidence × Ease), rank, decision (double down / invest / test / reduce / reject), status, estimated incremental registrations and attendees (ASSUMPTIONS), overlap %, overlap-adjusted net contribution, budget, owner, KPI and thresholds.",
    parameters: { type: "object", properties: {} },
    run: async () => {
      const { ranked, portfolio } = rankExperiments(await listExperiments());
      return {
        note: "Incremental contributions are planning estimates (assumptions), not observed results. No experiment has results unless get_experiment_performance shows data inside its window.",
        portfolio,
        experiments: ranked.map((e) => ({ id: e.id, rank: e.rank, title: e.title, ice: e.ice, impact: e.impact, confidence: e.confidence, ease: e.ease, decision: e.decision, status: e.status, owner: e.owner_name, owner_id: e.owner_id, linked_campaign_id: e.linked_campaign_id, est_incremental_registrations: e.est_incremental_registrations, est_incremental_attendees: e.est_incremental_attendees, overlap_pct: e.overlap_pct, net_attendees: e.net_attendees, budget_inr: e.budget_inr, cost_per_net_attendee: r2(e.cost_per_net_attendee), primary_kpi: e.primary_kpi, success_threshold: e.success_threshold, failure_threshold: e.failure_threshold, window: `${e.start_date ?? "?"} → ${e.end_date ?? "?"}`, open_tasks: e.open_task_count })),
      };
    },
  },
  {
    name: "get_experiment_performance",
    description: "Monitoring for ONE experiment: historical baseline of its channel(s) (evidence, not a result), whether its window has started, results recorded for its linked campaign inside the window, KPI value vs success/failure thresholds, and a verdict.",
    parameters: { type: "object", properties: { experiment: { type: "string", description: "Experiment id, slug or title" }, as_of: asOfArg }, required: ["experiment"] },
    run: async (a, ctx) => {
      const e = await resolveExperiment(a.experiment);
      if (!e) return { error: `No experiment matches "${a.experiment}".` };
      const p = await getExperimentPerformance(e.id, pickAsOf(a, ctx));
      if (!p) return { error: "Experiment not found" };
      return {
        experiment: { id: e.id, title: e.title, status: e.status, decision: e.decision, kpi: e.kpi_metric ? KPI_METRICS[e.kpi_metric].label : null, direction: e.kpi_direction, success_value: e.success_value, failure_value: e.failure_value, window: `${e.start_date} → ${e.end_date}`, test_design: e.test_design },
        historical_baseline: p.baseline ? { as_of: p.baseline.asOf, channels: p.baseline.campaigns.map((c) => c.campaign_name), kpi_value: r4(p.baseline.kpi_value), spend: p.baseline.totals.spend, registrants: p.baseline.totals.registrants, attendees: p.baseline.totals.attendees } : null,
        window: { ...p.window, kpi_value: r4(p.window.kpi_value) }, verdict: p.verdict, verdict_text: p.verdict_text,
      };
    },
  },
  {
    name: "list_tasks",
    description: "Execution tasks with status, priority, owner, deadline and linked campaign/experiment. Filter by status, campaign, owner or overdue_only. Deadlines are real calendar dates (today in IST is provided in the system context).",
    parameters: { type: "object", properties: { status: { type: "string", enum: ["backlog", "todo", "in_progress", "blocked", "completed"] }, campaign: { type: "string" }, owner: { type: "string" }, overdue_only: { type: "boolean" } } },
    run: async (a) => {
      const c = a.campaign ? await resolveCampaign(a.campaign) : null;
      const o = a.owner ? await resolveOwner(a.owner) : null;
      let rows = [...(await listTasks({ status: (a.status as string) ?? null, campaignId: c?.campaign_id ?? null, ownerId: o?.owner_id ?? null }))];
      const today = todayIST();
      if (a.overdue_only) rows = rows.filter((t) => t.status !== "completed" && t.due_date && t.due_date < today);
      return { today, count: rows.length, tasks: rows.map((t) => ({ id: t.id, title: t.title, status: t.status, priority: t.priority, owner: t.owner_name, due_date: t.due_date, overdue: !!(t.due_date && t.due_date < today && t.status !== "completed"), campaign: t.campaign_name, experiment: t.experiment_title, created_by: t.created_by })) };
    },
  },
  {
    name: "get_data_quality_report",
    description: "Data-quality and coverage facts: duplicates collapsed at import, excluded check-ins (denied, pending, unverified, non-external), repeat admissions, walk-ins without campaign, vendor credits, edited/app-created rows, standing caveats, and a list of things the dataset CANNOT answer. Call this before saying a question cannot be answered.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => getDataQualityReport(pickAsOf(a, ctx)),
  },
  {
    name: "get_targets",
    description: "Target history (every dated version with goals for identified people, registrations, verified visitors and marketing budget) and the version effective at the snapshot.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => ({ as_of: pickAsOf(a, ctx), effective: await getEffectiveTargets(makeSnapshot(pickAsOf(a, ctx))), history: await getTargetHistory() }),
  },
  {
    name: "get_scenario_forecast",
    description: "Forward-looking festival model for the proposed city: the observed CampusFest 2025 benchmark, user-entered assumptions (budget, capacity, overrides), and modelled base-case and stretch projections with the arithmetic steps. Clearly labels observed vs assumption vs projection.",
    parameters: { type: "object", properties: {} },
    run: async () => {
      const f = await getScenarioForecast();
      if (!f) return { error: "Scenario or dataset not available" };
      return { observed_benchmark: f.benchmark, assumptions: f.params, city: f.scenario.city, festival: { name: f.scenario.festival_name, start: f.scenario.festival_start, end: f.scenario.festival_end }, audiences_assumed: f.scenario.audiences, projections: { base: f.base, stretch: f.stretch }, experiments_net: f.experiments_net, warnings: f.warnings };
    },
  },
  {
    name: "get_insights",
    description: "The app's deterministic 'What needs attention?' engine: pacing, budget, efficiency, conversion, momentum, data-quality and execution insights, each with evidence numbers, expected improvement, risk and next action.",
    parameters: { type: "object", properties: { as_of: asOfArg } },
    run: async (a, ctx) => (await getInsights(pickAsOf(a, ctx))).map(({ task, ...i }) => ({ ...i, suggested_task: task ?? null })),
  },
  {
    name: "list_team_members",
    description: "Team members who can own campaigns and tasks (owner_id and name).",
    parameters: { type: "object", properties: {} },
    run: async () => listTeam(),
  },
  {
    name: "calculate",
    description: "Exact arithmetic for derived figures (e.g. reallocation scenarios, differences, ratios). Supports + - * / % ^ ( ) and min, max, round(x, digits), abs, sqrt. Write plain numbers without thousands separators; commas separate function arguments. Always use this instead of mental arithmetic.",
    parameters: { type: "object", properties: { expression: { type: "string" }, label: { type: "string", description: "What this calculation represents" } }, required: ["expression"] },
    run: async (a) => {
      try { return { label: a.label ?? null, expression: a.expression, result: evaluate(String(a.expression)) }; }
      catch (e) { return { error: (e as Error).message, expression: a.expression }; }
    },
  },
  {
    name: "propose_task",
    description: "Draft a task for user confirmation. Does NOT create anything — it returns a preview the user must confirm. Resolve the owner (name or owner_id), optional campaign and experiment. Suggest a realistic deadline (YYYY-MM-DD, on or after today in IST).",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string" }, description: { type: "string" },
        owner: { type: "string", description: "Team member name or owner_id" },
        priority: { type: "string", enum: ["low", "medium", "high", "urgent"] },
        due_date: { type: "string", description: "YYYY-MM-DD" },
        campaign: { type: "string", description: "Campaign ID or name to link" },
        experiment: { type: "string", description: "Experiment title or id to link" },
      },
      required: ["title", "priority"],
    },
    run: async (a, ctx) => {
      const owner = a.owner ? await resolveOwner(a.owner) : null;
      if (a.owner && !owner) return { error: `No team member matches "${a.owner}". Call list_team_members.` };
      const camp = a.campaign ? await resolveCampaign(a.campaign) : null;
      if (a.campaign && !camp) return { error: `No campaign matches "${a.campaign}".` };
      const exp = a.experiment ? await resolveExperiment(a.experiment) : null;
      if (a.experiment && !exp) return { error: `No experiment matches "${a.experiment}".` };
      const due = typeof a.due_date === "string" && DateStr.safeParse(a.due_date).success ? a.due_date : addDays(todayIST(), 7);
      const parsed = TaskInput.safeParse({ title: a.title, description: a.description ?? null, priority: a.priority, owner_id: owner?.owner_id ?? camp?.owner_id ?? null, due_date: due, campaign_id: camp?.campaign_id ?? null, experiment_id: exp?.id ?? null, status: "todo" });
      if (!parsed.success) return { error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
      const ownerName = owner?.owner_name ?? (camp?.owner_id ? (await resolveOwner(camp.owner_id))?.owner_name : null) ?? "Unassigned";
      const pa = await createPendingAction(ctx.conversationId, "create_task", { ...parsed.data, _display: { owner_name: ownerName, campaign_name: camp?.campaign_name ?? null, experiment_title: exp?.title ?? null } }, `Create task “${parsed.data.title}” for ${ownerName}, due ${due}`);
      ctx.proposed.push(pa);
      return { status: "awaiting_user_confirmation", pending_action_id: pa.id, preview: { ...parsed.data, owner_name: ownerName, campaign_name: camp?.campaign_name ?? null, experiment_title: exp?.title ?? null }, instruction: "Tell the user the task is ready to create and that they must confirm (button or reply 'confirm'). Do not claim it was created." };
    },
  },
  {
    name: "propose_campaign_budget_change",
    description: "Draft a change to a campaign's budget allocation (INR) for user confirmation. Nothing changes until the user confirms.",
    parameters: { type: "object", properties: { campaign: { type: "string" }, new_budget_inr: { type: "number" }, reason: { type: "string" } }, required: ["campaign", "new_budget_inr", "reason"] },
    run: async (a, ctx) => {
      const c = await resolveCampaign(a.campaign);
      if (!c) return { error: `No campaign matches "${a.campaign}".` };
      const v = z.number().int().min(0).safeParse(Math.round(Number(a.new_budget_inr)));
      if (!v.success) return { error: "new_budget_inr must be a non-negative whole number" };
      const [cur] = await getSql()<{ budget_inr: number | null }[]>`select budget_inr::float8 as budget_inr from campaigns where campaign_id = ${c.campaign_id}`;
      const pa = await createPendingAction(ctx.conversationId, "update_campaign_budget", { campaign_id: c.campaign_id, campaign_name: c.campaign_name, previous_budget_inr: cur.budget_inr, new_budget_inr: v.data, reason: a.reason }, `Set ${c.campaign_name} allocation to ₹${v.data.toLocaleString("en-IN")} (was ${cur.budget_inr == null ? "unset" : `₹${cur.budget_inr.toLocaleString("en-IN")}`})`);
      ctx.proposed.push(pa);
      return { status: "awaiting_user_confirmation", pending_action_id: pa.id, preview: pa.payload };
    },
  },
  {
    name: "propose_campaign_status_change",
    description: "Draft a campaign status change (draft, active, paused, completed, cancelled) for user confirmation.",
    parameters: { type: "object", properties: { campaign: { type: "string" }, status: { type: "string", enum: [...CAMPAIGN_STATUSES] }, reason: { type: "string" } }, required: ["campaign", "status", "reason"] },
    run: async (a, ctx) => {
      const c = await resolveCampaign(a.campaign);
      if (!c) return { error: `No campaign matches "${a.campaign}".` };
      if (!CAMPAIGN_STATUSES.includes(a.status as never)) return { error: "Invalid status" };
      const pa = await createPendingAction(ctx.conversationId, "update_campaign_status", { campaign_id: c.campaign_id, campaign_name: c.campaign_name, status: a.status, reason: a.reason }, `Change ${c.campaign_name} status to ${a.status}`);
      ctx.proposed.push(pa);
      return { status: "awaiting_user_confirmation", pending_action_id: pa.id, preview: pa.payload };
    },
  },
  {
    name: "propose_experiment_status_change",
    description: "Draft an experiment status change (proposed, approved, running, paused, completed, rejected) for user confirmation.",
    parameters: { type: "object", properties: { experiment: { type: "string" }, status: { type: "string", enum: [...EXPERIMENT_STATUSES] }, reason: { type: "string" } }, required: ["experiment", "status", "reason"] },
    run: async (a, ctx) => {
      const e = await resolveExperiment(a.experiment);
      if (!e) return { error: `No experiment matches "${a.experiment}".` };
      if (!EXPERIMENT_STATUSES.includes(a.status as never)) return { error: "Invalid status" };
      const pa = await createPendingAction(ctx.conversationId, "update_experiment_status", { experiment_id: e.id, experiment_title: e.title, previous_status: e.status, status: a.status, reason: a.reason }, `Change “${e.title}” status from ${e.status} to ${a.status}`);
      ctx.proposed.push(pa);
      return { status: "awaiting_user_confirmation", pending_action_id: pa.id, preview: pa.payload };
    },
  },
];

export const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

export function toolDeclarations() {
  return TOOLS.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));
}

/** Short human-readable label for the evidence panel. */
export function describeToolCall(name: string, args: Record<string, unknown>): string {
  const bits = Object.entries(args).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("|") : String(v)}`);
  return bits.length ? `${name}(${bits.join(", ")})` : `${name}()`;
}

export async function contextLine(asOf: string) {
  const meta = await getEventMeta();
  return { meta, today: todayIST(), asOf };
}
