import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const optDate = z.union([date, z.literal(""), z.null()]).optional().transform((v) => (v ? v : null));
const optText = (max = 2000) => z.union([z.string().max(max), z.null()]).optional().transform((v) => (v && v.trim() ? v.trim() : null));
const optInt = z.union([z.number().int().min(0), z.null(), z.nan()]).optional().transform((v) => (v == null || Number.isNaN(v) ? null : v));

export const CAMPAIGN_STATUSES = ["draft", "active", "paused", "completed", "cancelled"] as const;
export const TASK_STATUSES = ["backlog", "todo", "in_progress", "blocked", "completed"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const EXPERIMENT_STATUSES = ["proposed", "approved", "running", "paused", "completed", "rejected"] as const;
export const EXPERIMENT_DECISIONS = ["double_down", "invest", "test", "reduce", "reject"] as const;
export const KPI_METRIC_KEYS = ["registration_to_attendance_rate", "cost_per_registration", "cost_per_verified_attendee", "click_to_start_rate", "start_to_registration_rate", "registrations", "verified_attendees"] as const;

export const CampaignInput = z.object({
  campaign_name: z.string().trim().min(2, "Name is required").max(120),
  channel: z.string().trim().min(2, "Channel is required").max(60),
  target_audience: optText(500),
  objective: optText(500),
  owner_id: z.union([z.string().min(1), z.null()]).optional().transform((v) => v || null),
  status: z.enum(CAMPAIGN_STATUSES).default("active"),
  planned_start: optDate,
  planned_end: optDate,
  budget_inr: optInt,
  registration_goal: optInt,
  attendee_goal: optInt,
  notes: optText(4000),
}).refine((v) => !v.planned_start || !v.planned_end || v.planned_end >= v.planned_start, { message: "End date must be on or after start date", path: ["planned_end"] });
export type CampaignInputT = z.infer<typeof CampaignInput>;

export const CampaignPatch = z.object({
  owner_id: z.union([z.string().min(1), z.null()]).optional(),
  status: z.enum(CAMPAIGN_STATUSES).optional(),
  budget_inr: z.union([z.number().int().min(0), z.null()]).optional(),
  notes: z.union([z.string().max(4000), z.null()]).optional(),
});

export const TaskInput = z.object({
  title: z.string().trim().min(3, "At least 3 characters").max(200),
  description: optText(4000),
  status: z.enum(TASK_STATUSES).default("todo"),
  priority: z.enum(TASK_PRIORITIES).default("medium"),
  owner_id: z.union([z.string().min(1), z.null()]).optional().transform((v) => v || null),
  due_date: optDate,
  campaign_id: z.union([z.string().min(1), z.null()]).optional().transform((v) => v || null),
  experiment_id: z.union([z.string().uuid(), z.literal(""), z.null()]).optional().transform((v) => v || null),
});
export type TaskInputT = z.infer<typeof TaskInput>;
export const TaskPatch = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.union([z.string().max(4000), z.null()]).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  owner_id: z.union([z.string().min(1), z.null()]).optional(),
  due_date: z.union([date, z.null()]).optional(),
  campaign_id: z.union([z.string().min(1), z.null()]).optional(),
  experiment_id: z.union([z.string().uuid(), z.null()]).optional(),
  position: z.number().int().optional(),
});

const score = z.number().int().min(1).max(10);
export const ExperimentInput = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().max(4000).default(""),
  rationale: z.string().max(4000).default(""),
  linked_campaign_id: z.union([z.string().min(1), z.null()]).optional().transform((v) => v || null),
  baseline_channel_ids: z.array(z.string()).default([]),
  impact: score, confidence: score, ease: score,
  impact_note: optText(), confidence_note: optText(), ease_note: optText(),
  est_incremental_registrations: z.number().int().min(0).max(100000),
  est_incremental_attendees: z.number().int().min(0).max(100000),
  overlap_pct: z.number().min(0).max(100),
  estimate_basis: optText(),
  budget_inr: z.number().int().min(0).max(100000000),
  resources: optText(), timeline: optText(500),
  start_date: optDate, end_date: optDate,
  owner_id: z.union([z.string().min(1), z.null()]).optional().transform((v) => v || null),
  test_design: optText(), primary_kpi: optText(300),
  kpi_metric: z.union([z.enum(KPI_METRIC_KEYS), z.null()]).optional().transform((v) => v ?? null),
  kpi_direction: z.enum(["higher", "lower"]).default("higher"),
  success_value: z.union([z.number(), z.null()]).optional().transform((v) => v ?? null),
  failure_value: z.union([z.number(), z.null()]).optional().transform((v) => v ?? null),
  secondary_kpis: z.array(z.string().max(200)).default([]),
  risks: optText(), success_threshold: optText(500), failure_threshold: optText(500),
  critical_variable: optText(500), corrective_action: optText(1000),
  status: z.enum(EXPERIMENT_STATUSES).default("proposed"),
  decision: z.enum(EXPERIMENT_DECISIONS).default("test"),
  priority_override: z.union([z.number().int().min(1).max(99), z.null()]).optional().transform((v) => v ?? null),
});
export type ExperimentInputT = z.infer<typeof ExperimentInput>;
export const ExperimentPatch = ExperimentInput.partial();

export const MarketingInput = z.object({
  campaign_id: z.string().min(1),
  activity_date: date,
  impressions: z.number().int().min(0).default(0),
  clicks: z.number().int().min(0).default(0),
  reported_reach: z.number().int().min(0).default(0),
  landing_page_sessions: z.number().int().min(0).default(0),
  registration_starts: z.number().int().min(0).default(0),
  marketing_spend_inr: z.number().int().min(-10000000).max(10000000),
  platform: optText(80),
  note: optText(500),
});
export const MarketingPatch = MarketingInput.omit({ campaign_id: true }).partial();

export const TargetInput = z.object({
  effective_date: date,
  effective_time: z.string().regex(/^\d{2}:\d{2}$/).default("09:00"),
  identified_external_people_goal: z.number().int().min(0),
  registration_goal: z.number().int().min(0),
  unique_external_visitors_goal: z.number().int().min(0),
  marketing_budget_inr: z.number().int().min(0),
  target_version: z.string().trim().min(2).max(120),
  note: optText(500),
});
export const TargetPatch = TargetInput.omit({ effective_date: true, effective_time: true }).partial();

export const RegistrationInput = z.object({
  person_name: z.string().trim().min(2).max(120),
  person_type: z.enum(["external", "internal", "staff", "test"]).default("external"),
  campaign_id: z.union([z.string().min(1), z.null()]).optional().transform((v) => v || null),
  registered_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use YYYY-MM-DDTHH:mm"),
  status: z.enum(["interested", "confirmed", "waitlisted", "cancelled"]).default("confirmed"),
});
export const StatusChangeInput = z.object({
  registration_id: z.string().min(1),
  status: z.enum(["interested", "confirmed", "waitlisted", "cancelled"]),
  effective_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
});
export const CheckinInput = z.object({
  person_id: z.string().min(1),
  occurred_at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  result: z.enum(["admitted", "denied", "pending"]).default("admitted"),
  verification: z.enum(["verified", "unverified"]).default("verified"),
  source: z.enum(["scanner", "manual"]).default("manual"),
});

export const ScenarioPatch = z.object({
  workspace_name: z.string().trim().min(2).max(80).optional(),
  presenter_name: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  festival_name: z.string().trim().min(2).max(120).optional(),
  festival_start: z.union([date, z.null()]).optional(),
  festival_end: z.union([date, z.null()]).optional(),
  venue_capacity_unique: z.union([z.number().int().positive(), z.null()]).optional(),
  base_budget_inr: z.number().int().min(0).optional(),
  stretch_budget_inr: z.union([z.number().int().min(0), z.null()]).optional(),
  cpr_override_inr: z.union([z.number().positive(), z.null()]).optional(),
  show_rate_override: z.union([z.number().min(0).max(1), z.null()]).optional(),
  walkin_uplift_override: z.union([z.number().min(0).max(1), z.null()]).optional(),
  identified_to_reg_override: z.union([z.number().min(0).max(1), z.null()]).optional(),
  stretch_show_rate_uplift_pp: z.number().min(0).max(50).optional(),
  audiences: z.array(z.object({
    key: z.string(), name: z.string().min(2).max(160), size_assumption: z.union([z.number().int().min(0), z.null()]),
    size_basis: z.string().max(500), why: z.string().max(500), channels: z.array(z.string()), priority: z.number().int().min(1).max(9),
  })).optional(),
  city_sources: z.array(z.object({ fact: z.string().max(500), title: z.string().max(200), url: z.string().url() })).optional(),
});

export const TeamMemberInput = z.object({
  owner_name: z.string().trim().min(2).max(80),
  role: optText(80),
  email: z.union([z.string().email(), z.literal(""), z.null()]).optional().transform((v) => v || null),
});
