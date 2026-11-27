import { randomBytes } from "node:crypto";
import { getSql } from "./db";
import type { z } from "zod";
import type {
  CampaignInput, CampaignPatch, CheckinInput, ExperimentInput, ExperimentPatch, MarketingInput, MarketingPatch,
  RegistrationInput, ScenarioPatch, StatusChangeInput, TargetInput, TargetPatch, TaskInput, TaskPatch, TeamMemberInput,
} from "./schemas";

/**
 * All writes go through this module (UI API routes and the AI action executor
 * share it). Source rows that are edited keep their original workbook values in
 * source_snapshot and receive edited_at, so a re-import never overwrites edits
 * and the Data page can show what changed.
 */

const rid = (p: string) => `${p}-${randomBytes(4).toString("hex").toUpperCase()}`;
const ist = (local: string) => `${local}:00+05:30`;

async function log(actor: string, entity: string, entityId: string | null, action: string, summary: string, detail?: unknown) {
  const sql = getSql();
  await sql`insert into activity_log (actor, entity, entity_id, action, summary, detail)
            values (${actor}, ${entity}, ${entityId}, ${action}, ${summary}, ${detail ? sql.json(detail as never) : null})`;
}

export class NotFoundError extends Error { constructor(what: string) { super(`${what} not found`); this.name = "NotFoundError"; } }

// ------------------------------------------------------------------ team
export async function listTeam() {
  const sql = getSql();
  return sql<{ owner_id: string; owner_name: string; role: string | null; email: string | null; origin: string }[]>`
    select owner_id, owner_name, role, email, origin from team_members order by owner_name`;
}
export async function createTeamMember(v: z.infer<typeof TeamMemberInput>) {
  const sql = getSql();
  const id = rid("TM");
  await sql`insert into team_members (owner_id, owner_name, role, email, origin) values (${id}, ${v.owner_name}, ${v.role}, ${v.email}, 'app')`;
  await log("user", "team_member", id, "create", `Added team member ${v.owner_name}`);
  return { owner_id: id };
}

// ------------------------------------------------------------------ campaigns
export async function createCampaign(v: z.infer<typeof CampaignInput>, actor = "user") {
  const sql = getSql();
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int + 1 as n from campaigns where origin = 'app'`;
  let id = `AC${String(n).padStart(2, "0")}`;
  while ((await sql`select 1 from campaigns where campaign_id = ${id}`).length) id = rid("AC");
  await sql`
    insert into campaigns (campaign_id, campaign_name, channel, target_audience, objective, owner_id, planned_start_at, planned_end_at,
      status, budget_inr, registration_goal, attendee_goal, notes, origin)
    values (${id}, ${v.campaign_name}, ${v.channel}, ${v.target_audience}, ${v.objective}, ${v.owner_id},
      ${v.planned_start ? `${v.planned_start}T00:00:00+05:30` : null}::timestamptz, ${v.planned_end ? `${v.planned_end}T23:59:00+05:30` : null}::timestamptz,
      ${v.status}, ${v.budget_inr}, ${v.registration_goal}, ${v.attendee_goal}, ${v.notes}, 'app')`;
  await log(actor, "campaign", id, "create", `Created campaign ${v.campaign_name}`);
  return { campaign_id: id };
}

export async function updateCampaign(id: string, v: z.infer<typeof CampaignInput>, actor = "user") {
  const sql = getSql();
  const [cur] = await sql<{ campaign_name: string; channel: string; target_audience: string | null; objective: string | null; owner_id: string | null; ps: string | null; pe: string | null; origin: string }[]>`
    select campaign_name, channel, target_audience, objective, owner_id,
      to_char(planned_start_at at time zone 'Asia/Kolkata','YYYY-MM-DD') as ps, to_char(planned_end_at at time zone 'Asia/Kolkata','YYYY-MM-DD') as pe, origin
    from campaigns where campaign_id = ${id}`;
  if (!cur) throw new NotFoundError("Campaign");
  const sourceChanged = cur.origin === "source" && (cur.campaign_name !== v.campaign_name || cur.channel !== v.channel || cur.target_audience !== v.target_audience
    || cur.objective !== v.objective || cur.owner_id !== v.owner_id || cur.ps !== v.planned_start || cur.pe !== v.planned_end);
  await sql`
    update campaigns set campaign_name = ${v.campaign_name}, channel = ${v.channel}, target_audience = ${v.target_audience}, objective = ${v.objective},
      owner_id = ${v.owner_id},
      planned_start_at = case when ${v.planned_start}::date is null then null
        when to_char(planned_start_at at time zone 'Asia/Kolkata','YYYY-MM-DD') = ${v.planned_start} then planned_start_at
        else (${v.planned_start}::date)::timestamp at time zone 'Asia/Kolkata' end,
      planned_end_at = case when ${v.planned_end}::date is null then null
        when to_char(planned_end_at at time zone 'Asia/Kolkata','YYYY-MM-DD') = ${v.planned_end} then planned_end_at
        else ((${v.planned_end}::date) + time '23:59')::timestamp at time zone 'Asia/Kolkata' end,
      status = ${v.status}, budget_inr = ${v.budget_inr}, registration_goal = ${v.registration_goal}, attendee_goal = ${v.attendee_goal}, notes = ${v.notes},
      edited_at = case when ${sourceChanged} then now() else edited_at end
    where campaign_id = ${id}`;
  await log(actor, "campaign", id, "update", `Updated campaign ${v.campaign_name}`);
}

export async function patchCampaign(id: string, v: z.infer<typeof CampaignPatch>, actor = "user") {
  const sql = getSql();
  const [cur] = await sql<{ campaign_name: string; budget_inr: number | null; status: string }[]>`select campaign_name, budget_inr::float8 as budget_inr, status from campaigns where campaign_id = ${id}`;
  if (!cur) throw new NotFoundError("Campaign");
  await sql`update campaigns set
      owner_id = case when ${v.owner_id !== undefined} then ${v.owner_id ?? null} else owner_id end,
      status = coalesce(${v.status ?? null}, status),
      budget_inr = case when ${v.budget_inr !== undefined} then ${v.budget_inr ?? null}::bigint else budget_inr end,
      notes = case when ${v.notes !== undefined} then ${v.notes ?? null} else notes end
    where campaign_id = ${id}`;
  const parts = [v.status && `status → ${v.status}`, v.budget_inr !== undefined && `budget → ${v.budget_inr == null ? "none" : `₹${v.budget_inr.toLocaleString("en-IN")}`}`, v.owner_id !== undefined && "owner changed", v.notes !== undefined && "notes edited"].filter(Boolean);
  await log(actor, "campaign", id, "update", `${cur.campaign_name}: ${parts.join(", ")}`, { before: cur, after: v });
  return getCampaignRow(id);
}

export async function getCampaignRow(id: string) {
  const sql = getSql();
  const [r] = await sql`select campaign_id, campaign_name, channel, status, budget_inr::float8 as budget_inr, owner_id, notes, origin, edited_at::text, updated_at::text from campaigns where campaign_id = ${id}`;
  return r ?? null;
}

// ------------------------------------------------------------------ marketing daily
export async function listMarketing(opts: { campaignId?: string | null; limit?: number; offset?: number; origin?: string | null }) {
  const sql = getSql();
  const cid = opts.campaignId ?? null;
  const org = opts.origin ?? null;
  const rows = await sql`
    select m.activity_id, m.campaign_id, c.campaign_name, m.activity_date::text, m.impressions, m.clicks, m.reported_reach, m.landing_page_sessions,
      m.registration_starts, m.marketing_spend_inr::float8 as marketing_spend_inr, m.platform, m.note, m.origin, m.edited_at::text, m.source_snapshot
    from marketing_daily m join campaigns c using (campaign_id)
    where (${cid}::text is null or m.campaign_id = ${cid}) and (${org}::text is null or m.origin = ${org})
    order by m.activity_date desc, m.campaign_id limit ${opts.limit ?? 50} offset ${opts.offset ?? 0}`;
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from marketing_daily where (${cid}::text is null or campaign_id = ${cid}) and (${org}::text is null or origin = ${org})`;
  return { rows, total: n };
}
export async function createMarketing(v: z.infer<typeof MarketingInput>, actor = "user") {
  const sql = getSql();
  const id = rid("APP-MD");
  await sql`insert into marketing_daily (activity_id, campaign_id, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform, note, origin)
    values (${id}, ${v.campaign_id}, ${v.activity_date}::date, ${v.impressions}, ${v.clicks}, ${v.reported_reach}, ${v.landing_page_sessions}, ${v.registration_starts}, ${v.marketing_spend_inr}, ${v.platform ?? "manual entry"}, ${v.note}, 'app')`;
  await log(actor, "marketing_daily", id, "create", `Logged ${v.activity_date} activity for ${v.campaign_id}: spend ₹${v.marketing_spend_inr.toLocaleString("en-IN")}`);
  return { activity_id: id };
}
export async function updateMarketing(id: string, v: z.infer<typeof MarketingPatch>, actor = "user") {
  const sql = getSql();
  const [cur] = await sql`select * from marketing_daily where activity_id = ${id}`;
  if (!cur) throw new NotFoundError("Marketing record");
  const pick = <T,>(k: keyof typeof v, fallback: T) => (v[k] === undefined ? fallback : (v[k] as T));
  await sql`update marketing_daily set
      activity_date = ${pick("activity_date", cur.activity_date)}::date, impressions = ${pick("impressions", cur.impressions)},
      clicks = ${pick("clicks", cur.clicks)}, reported_reach = ${pick("reported_reach", cur.reported_reach)},
      landing_page_sessions = ${pick("landing_page_sessions", cur.landing_page_sessions)}, registration_starts = ${pick("registration_starts", cur.registration_starts)},
      marketing_spend_inr = ${pick("marketing_spend_inr", cur.marketing_spend_inr)}, platform = ${pick("platform", cur.platform)}, note = ${pick("note", cur.note)},
      edited_at = case when origin = 'source' then now() else edited_at end
    where activity_id = ${id}`;
  await log(actor, "marketing_daily", id, "update", `Edited marketing record ${id}`, { before: { spend: cur.marketing_spend_inr, clicks: cur.clicks }, after: v });
}
export async function revertMarketing(id: string) {
  const sql = getSql();
  const [cur] = await sql`select source_snapshot, origin from marketing_daily where activity_id = ${id}`;
  if (!cur || cur.origin !== "source" || !cur.source_snapshot) throw new NotFoundError("Source marketing record");
  const s = cur.source_snapshot as Record<string, number | string>;
  await sql`update marketing_daily set impressions = ${Number(s.impressions)}, clicks = ${Number(s.clicks)}, reported_reach = ${Number(s.reported_reach)},
    landing_page_sessions = ${Number(s.landing_page_sessions)}, registration_starts = ${Number(s.registration_starts)},
    marketing_spend_inr = ${Math.round(Number(s.marketing_spend_inr))}, activity_date = ${String(s.activity_date).slice(0, 10)}::date,
    platform = ${String(s.platform)}, note = null, edited_at = null where activity_id = ${id}`;
  await log("user", "marketing_daily", id, "revert", `Reverted ${id} to workbook values`);
}
export async function deleteMarketing(id: string) {
  const sql = getSql();
  const [cur] = await sql`select origin from marketing_daily where activity_id = ${id}`;
  if (!cur) throw new NotFoundError("Marketing record");
  if (cur.origin === "source") throw new Error("Source records can be edited or reverted, not deleted. Set spend and counts to 0 instead.");
  await sql`delete from marketing_daily where activity_id = ${id}`;
  await log("user", "marketing_daily", id, "delete", `Deleted app marketing record ${id}`);
}

// ------------------------------------------------------------------ targets
export async function createTarget(v: z.infer<typeof TargetInput>) {
  const sql = getSql();
  const eff = `${v.effective_date}T${v.effective_time}:00+05:30`;
  const id = `TV-APP-${v.effective_date.replace(/-/g, "")}${v.effective_time.replace(":", "")}-${randomBytes(2).toString("hex")}`;
  await sql`insert into target_versions (target_id, effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr, target_version, note, origin)
    values (${id}, ${eff}::timestamptz, ${v.identified_external_people_goal}, ${v.registration_goal}, ${v.unique_external_visitors_goal}, ${v.marketing_budget_inr}, ${v.target_version}, ${v.note}, 'app')`;
  await log("user", "target_version", id, "create", `New target version "${v.target_version}" effective ${v.effective_date} ${v.effective_time} IST`);
  return { target_id: id };
}
export async function updateTarget(id: string, v: z.infer<typeof TargetPatch>) {
  const sql = getSql();
  const [cur] = await sql`select * from target_versions where target_id = ${id}`;
  if (!cur) throw new NotFoundError("Target version");
  await sql`update target_versions set
    identified_external_people_goal = coalesce(${v.identified_external_people_goal ?? null}, identified_external_people_goal),
    registration_goal = coalesce(${v.registration_goal ?? null}, registration_goal),
    unique_external_visitors_goal = coalesce(${v.unique_external_visitors_goal ?? null}, unique_external_visitors_goal),
    marketing_budget_inr = coalesce(${v.marketing_budget_inr ?? null}::bigint, marketing_budget_inr),
    target_version = coalesce(${v.target_version ?? null}, target_version),
    note = case when ${v.note !== undefined} then ${v.note ?? null} else note end,
    edited_at = case when origin = 'source' then now() else edited_at end
    where target_id = ${id}`;
  await log("user", "target_version", id, "update", `Edited target version ${cur.target_version}`, { before: cur, after: v });
}
export async function revertTarget(id: string) {
  const sql = getSql();
  const [cur] = await sql`select source_snapshot, origin from target_versions where target_id = ${id}`;
  if (!cur || cur.origin !== "source" || !cur.source_snapshot) throw new NotFoundError("Source target version");
  const s = cur.source_snapshot as Record<string, number | string>;
  await sql`update target_versions set identified_external_people_goal = ${Number(s.identified_external_people_goal)}, registration_goal = ${Number(s.registration_goal)},
    unique_external_visitors_goal = ${Number(s.unique_external_visitors_goal)}, marketing_budget_inr = ${Number(s.marketing_budget_inr)},
    target_version = ${String(s.target_version)}, note = null, edited_at = null where target_id = ${id}`;
  await log("user", "target_version", id, "revert", `Reverted target version to workbook values`);
}
export async function deleteTarget(id: string) {
  const sql = getSql();
  const [cur] = await sql`select origin, target_version from target_versions where target_id = ${id}`;
  if (!cur) throw new NotFoundError("Target version");
  if (cur.origin === "source") throw new Error("Source target versions can be edited or reverted, not deleted.");
  await sql`delete from target_versions where target_id = ${id}`;
  await log("user", "target_version", id, "delete", `Deleted target version ${cur.target_version}`);
}

// ------------------------------------------------------------------ people-level records
export async function createRegistration(v: z.infer<typeof RegistrationInput>) {
  const sql = getSql();
  const person_id = rid("APP-P"), registration_id = rid("APP-R"), history_id = rid("APP-RH");
  const ts = ist(v.registered_at);
  await sql.begin(async (tx) => {
    await tx`insert into people (person_id, person_name, person_type, first_seen_at, first_touch_source, first_campaign_id, origin)
             values (${person_id}, ${v.person_name}, ${v.person_type}, ${ts}::timestamptz, ${v.campaign_id ? "campaign" : "manual"}, ${v.campaign_id}, 'app')`;
    await tx`insert into registrations (registration_id, person_id, campaign_id, registered_at, origin) values (${registration_id}, ${person_id}, ${v.campaign_id}, ${ts}::timestamptz, 'app')`;
    await tx`insert into registration_history (history_id, registration_id, person_id, campaign_id, effective_at, status, origin)
             values (${history_id}, ${registration_id}, ${person_id}, ${v.campaign_id}, ${ts}::timestamptz, ${v.status}, 'app')`;
  });
  await log("user", "registration", registration_id, "create", `Recorded registration for ${v.person_name} (${v.status})`);
  return { person_id, registration_id };
}
export async function addStatusVersion(v: z.infer<typeof StatusChangeInput>) {
  const sql = getSql();
  const [reg] = await sql`select person_id, campaign_id from registrations where registration_id = ${v.registration_id}`;
  if (!reg) throw new NotFoundError("Registration");
  const id = rid("APP-RH");
  await sql`insert into registration_history (history_id, registration_id, person_id, campaign_id, effective_at, status, origin)
            values (${id}, ${v.registration_id}, ${reg.person_id}, ${reg.campaign_id}, ${ist(v.effective_at)}::timestamptz, ${v.status}, 'app')`;
  await log("user", "registration", v.registration_id, "status", `Registration ${v.registration_id} → ${v.status} from ${v.effective_at} IST`);
  return { history_id: id };
}
export async function createCheckin(v: z.infer<typeof CheckinInput>) {
  const sql = getSql();
  const [p] = await sql`select p.person_id, p.person_name, (select registration_id from registrations r where r.person_id = p.person_id order by registered_at limit 1) as registration_id,
    (select campaign_id from registrations r where r.person_id = p.person_id order by registered_at limit 1) as campaign_id from people p where p.person_id = ${v.person_id}`;
  if (!p) throw new NotFoundError("Person");
  const id = rid("APP-CHK");
  await sql`insert into checkins (event_id, person_id, registration_id, campaign_id, occurred_at, result, verification, source, origin)
            values (${id}, ${v.person_id}, ${p.registration_id}, ${p.campaign_id}, ${ist(v.occurred_at)}::timestamptz, ${v.result}, ${v.verification}, ${v.source}, 'app')`;
  await log("user", "checkin", id, "create", `Recorded ${v.result}/${v.verification} check-in for ${p.person_name}`);
  return { event_id: id };
}
export async function searchPeople(q: string) {
  const sql = getSql();
  const like = `%${q}%`;
  return sql`select p.person_id, p.person_name, p.person_type, p.origin,
      (select registration_id from registrations r where r.person_id = p.person_id order by registered_at limit 1) as registration_id,
      (select status from registration_history h where h.person_id = p.person_id order by effective_at desc, history_id desc limit 1) as latest_status
    from people p where p.person_id ilike ${like} or p.person_name ilike ${like} order by p.person_id limit 25`;
}
export async function listAppPeopleRecords() {
  const sql = getSql();
  return sql`
    select 'registration' as kind, r.registration_id as id, p.person_name as label, r.campaign_id, r.registered_at::text as at,
      (select status from registration_history h where h.registration_id = r.registration_id order by effective_at desc, history_id desc limit 1) as status
    from registrations r join people p using (person_id) where r.origin = 'app'
    union all
    select 'checkin', c.event_id, p.person_name, c.campaign_id, c.occurred_at::text, c.result || '/' || c.verification from checkins c join people p using (person_id) where c.origin = 'app'
    union all
    select 'status', h.history_id, p.person_name, h.campaign_id, h.effective_at::text, h.status from registration_history h join people p using (person_id)
      where h.origin = 'app' and h.registration_id in (select registration_id from registrations where origin = 'source')
    order by at desc limit 100`;
}
export async function deleteAppRecord(kind: "registration" | "checkin" | "status", id: string) {
  const sql = getSql();
  if (kind === "checkin") await sql`delete from checkins where event_id = ${id} and origin = 'app'`;
  else if (kind === "status") await sql`delete from registration_history where history_id = ${id} and origin = 'app'`;
  else {
    const [r] = await sql`select person_id from registrations where registration_id = ${id} and origin = 'app'`;
    if (!r) throw new NotFoundError("App registration");
    await sql.begin(async (tx) => {
      await tx`delete from checkins where registration_id = ${id}`;
      await tx`delete from registrations where registration_id = ${id}`;
      await tx`delete from people where person_id = ${r.person_id} and origin = 'app' and not exists (select 1 from registrations where person_id = ${r.person_id})`;
    });
  }
  await log("user", kind, id, "delete", `Deleted app-created ${kind} ${id}`);
}

// ------------------------------------------------------------------ tasks
export type TaskRow = {
  id: string; title: string; description: string | null; status: string; priority: string; owner_id: string | null; owner_name: string | null;
  due_date: string | null; campaign_id: string | null; campaign_name: string | null; experiment_id: string | null; experiment_title: string | null;
  created_by: string; position: number; created_at: string; updated_at: string; completed_at: string | null;
};
export async function listTasks(f: { campaignId?: string | null; experimentId?: string | null; status?: string | null; ownerId?: string | null } = {}) {
  const sql = getSql();
  return sql<TaskRow[]>`
    select t.id, t.title, t.description, t.status, t.priority, t.owner_id, tm.owner_name, t.due_date::text, t.campaign_id, c.campaign_name,
      t.experiment_id, e.title as experiment_title, t.created_by, t.position, t.created_at::text, t.updated_at::text, t.completed_at::text
    from tasks t left join team_members tm on tm.owner_id = t.owner_id left join campaigns c on c.campaign_id = t.campaign_id
      left join experiments e on e.id = t.experiment_id
    where (${f.campaignId ?? null}::text is null or t.campaign_id = ${f.campaignId ?? null})
      and (${f.experimentId ?? null}::uuid is null or t.experiment_id = ${f.experimentId ?? null}::uuid)
      and (${f.status ?? null}::text is null or t.status = ${f.status ?? null})
      and (${f.ownerId ?? null}::text is null or t.owner_id = ${f.ownerId ?? null})
    order by t.position, t.due_date nulls last, t.created_at desc`;
}
export async function getTask(id: string) {
  const rows = await getSql()<TaskRow[]>`
    select t.id, t.title, t.description, t.status, t.priority, t.owner_id, tm.owner_name, t.due_date::text, t.campaign_id, c.campaign_name,
      t.experiment_id, e.title as experiment_title, t.created_by, t.position, t.created_at::text, t.updated_at::text, t.completed_at::text
    from tasks t left join team_members tm on tm.owner_id = t.owner_id left join campaigns c on c.campaign_id = t.campaign_id
      left join experiments e on e.id = t.experiment_id where t.id = ${id}::uuid`;
  return rows[0] ?? null;
}
export async function createTask(v: z.infer<typeof TaskInput>, actor: "user" | "ai" | "system" = "user", sourceRef?: string) {
  const sql = getSql();
  const [r] = await sql<{ id: string }[]>`
    insert into tasks (title, description, status, priority, owner_id, due_date, campaign_id, experiment_id, created_by, source_ref, completed_at)
    values (${v.title}, ${v.description}, ${v.status}, ${v.priority}, ${v.owner_id}, ${v.due_date}::date, ${v.campaign_id}, ${v.experiment_id}::uuid,
      ${actor}, ${sourceRef ?? null}, ${v.status === "completed" ? sql`now()` : null})
    returning id`;
  await log(actor, "task", r.id, "create", `${actor === "ai" ? "AI analyst created" : "Created"} task “${v.title}”`);
  return getTask(r.id);
}
export async function updateTask(id: string, v: z.infer<typeof TaskPatch>) {
  const sql = getSql();
  const cur = await getTask(id);
  if (!cur) throw new NotFoundError("Task");
  const has = (k: keyof typeof v) => v[k] !== undefined;
  await sql`update tasks set
    title = coalesce(${v.title ?? null}, title),
    description = case when ${has("description")} then ${v.description ?? null} else description end,
    status = coalesce(${v.status ?? null}, status), priority = coalesce(${v.priority ?? null}, priority),
    owner_id = case when ${has("owner_id")} then ${v.owner_id ?? null} else owner_id end,
    due_date = case when ${has("due_date")} then ${v.due_date ?? null}::date else due_date end,
    campaign_id = case when ${has("campaign_id")} then ${v.campaign_id ?? null} else campaign_id end,
    experiment_id = case when ${has("experiment_id")} then ${v.experiment_id ?? null}::uuid else experiment_id end,
    position = coalesce(${v.position ?? null}, position),
    completed_at = case when ${v.status ?? null}::text = 'completed' and status <> 'completed' then now()
                        when ${v.status ?? null}::text is not null and ${v.status ?? null}::text <> 'completed' then null else completed_at end
    where id = ${id}::uuid`;
  if (v.status && v.status !== cur.status) await log("user", "task", id, "status", `“${cur.title}” → ${v.status.replace("_", " ")}`);
  else await log("user", "task", id, "update", `Edited task “${v.title ?? cur.title}”`);
  return getTask(id);
}
export async function deleteTask(id: string) {
  const sql = getSql();
  const cur = await getTask(id);
  if (!cur) throw new NotFoundError("Task");
  await sql`delete from tasks where id = ${id}::uuid`;
  await log("user", "task", id, "delete", `Deleted task “${cur.title}”`);
}

// ------------------------------------------------------------------ experiments
export async function createExperiment(v: z.infer<typeof ExperimentInput>) {
  const sql = getSql();
  const [r] = await sql<{ id: string }[]>`
    insert into experiments (title, description, rationale, linked_campaign_id, baseline_channel_ids, impact, confidence, ease, impact_note, confidence_note, ease_note,
      est_incremental_registrations, est_incremental_attendees, overlap_pct, estimate_basis, budget_inr, resources, timeline, start_date, end_date, owner_id,
      test_design, primary_kpi, kpi_metric, kpi_direction, success_value, failure_value, secondary_kpis, risks, success_threshold, failure_threshold, status, decision, priority_override, critical_variable, corrective_action)
    values (${v.title}, ${v.description}, ${v.rationale}, ${v.linked_campaign_id}, ${v.baseline_channel_ids}, ${v.impact}, ${v.confidence}, ${v.ease},
      ${v.impact_note}, ${v.confidence_note}, ${v.ease_note}, ${v.est_incremental_registrations}, ${v.est_incremental_attendees}, ${v.overlap_pct},
      ${v.estimate_basis}, ${v.budget_inr}, ${v.resources}, ${v.timeline}, ${v.start_date}::date, ${v.end_date}::date, ${v.owner_id}, ${v.test_design},
      ${v.primary_kpi}, ${v.kpi_metric}, ${v.kpi_direction}, ${v.success_value}, ${v.failure_value}, ${v.secondary_kpis}, ${v.risks},
      ${v.success_threshold}, ${v.failure_threshold}, ${v.status}, ${v.decision}, ${v.priority_override}, ${v.critical_variable}, ${v.corrective_action})
    returning id`;
  await log("user", "experiment", r.id, "create", `Added experiment “${v.title}”`);
  return { id: r.id };
}
export async function updateExperiment(id: string, v: z.infer<typeof ExperimentPatch>, actor = "user") {
  const sql = getSql();
  const [cur] = await sql`select *, start_date::text as start_date, end_date::text as end_date, overlap_pct::float8 as overlap_pct, budget_inr::float8 as budget_inr, success_value::float8 as success_value, failure_value::float8 as failure_value from experiments where id = ${id}::uuid`;
  if (!cur) throw new NotFoundError("Experiment");
  const next = { ...cur, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined)) } as Record<string, unknown>;
  await sql`update experiments set title = ${next.title as string}, description = ${next.description as string}, rationale = ${next.rationale as string},
    linked_campaign_id = ${(next.linked_campaign_id as string) ?? null}, baseline_channel_ids = ${next.baseline_channel_ids as string[]},
    impact = ${next.impact as number}, confidence = ${next.confidence as number}, ease = ${next.ease as number},
    impact_note = ${(next.impact_note as string) ?? null}, confidence_note = ${(next.confidence_note as string) ?? null}, ease_note = ${(next.ease_note as string) ?? null},
    est_incremental_registrations = ${next.est_incremental_registrations as number}, est_incremental_attendees = ${next.est_incremental_attendees as number},
    overlap_pct = ${Number(next.overlap_pct)}, estimate_basis = ${(next.estimate_basis as string) ?? null}, budget_inr = ${Number(next.budget_inr)},
    resources = ${(next.resources as string) ?? null}, timeline = ${(next.timeline as string) ?? null},
    start_date = ${next.start_date ? String(next.start_date).slice(0, 10) : null}::date, end_date = ${next.end_date ? String(next.end_date).slice(0, 10) : null}::date,
    owner_id = ${(next.owner_id as string) ?? null}, test_design = ${(next.test_design as string) ?? null}, primary_kpi = ${(next.primary_kpi as string) ?? null},
    kpi_metric = ${(next.kpi_metric as string) ?? null}, kpi_direction = ${next.kpi_direction as string},
    success_value = ${next.success_value == null ? null : Number(next.success_value)}, failure_value = ${next.failure_value == null ? null : Number(next.failure_value)},
    secondary_kpis = ${next.secondary_kpis as string[]}, risks = ${(next.risks as string) ?? null}, success_threshold = ${(next.success_threshold as string) ?? null},
    failure_threshold = ${(next.failure_threshold as string) ?? null}, critical_variable = ${(next.critical_variable as string) ?? null}, corrective_action = ${(next.corrective_action as string) ?? null}, status = ${next.status as string}, decision = ${next.decision as string},
    priority_override = ${(next.priority_override as number) ?? null}
    where id = ${id}::uuid`;
  const changed = Object.keys(v).filter((k) => JSON.stringify((v as Record<string, unknown>)[k]) !== JSON.stringify(cur[k]));
  await log(actor, "experiment", id, "update", `${cur.title}: ${changed.length ? changed.join(", ") : "saved"}${v.status && v.status !== cur.status ? ` (status → ${v.status})` : ""}`);
}
export async function deleteExperiment(id: string) {
  const sql = getSql();
  const [cur] = await sql`select title from experiments where id = ${id}::uuid`;
  if (!cur) throw new NotFoundError("Experiment");
  await sql`delete from experiments where id = ${id}::uuid`;
  await log("user", "experiment", id, "delete", `Deleted experiment “${cur.title}”`);
}

// ------------------------------------------------------------------ scenario
export async function updateScenario(v: z.infer<typeof ScenarioPatch>) {
  const sql = getSql();
  const has = (k: keyof typeof v) => v[k] !== undefined;
  await sql`update scenario set
    workspace_name = coalesce(${v.workspace_name ?? null}, workspace_name), presenter_name = coalesce(${v.presenter_name ?? null}, presenter_name),
    city = coalesce(${v.city ?? null}, city), festival_name = coalesce(${v.festival_name ?? null}, festival_name),
    festival_start = case when ${has("festival_start")} then ${v.festival_start ?? null}::date else festival_start end,
    festival_end = case when ${has("festival_end")} then ${v.festival_end ?? null}::date else festival_end end,
    venue_capacity_unique = case when ${has("venue_capacity_unique")} then ${v.venue_capacity_unique ?? null}::int else venue_capacity_unique end,
    base_budget_inr = coalesce(${v.base_budget_inr ?? null}::bigint, base_budget_inr),
    stretch_budget_inr = case when ${has("stretch_budget_inr")} then ${v.stretch_budget_inr ?? null}::bigint else stretch_budget_inr end,
    cpr_override_inr = case when ${has("cpr_override_inr")} then ${v.cpr_override_inr ?? null}::numeric else cpr_override_inr end,
    show_rate_override = case when ${has("show_rate_override")} then ${v.show_rate_override ?? null}::numeric else show_rate_override end,
    walkin_uplift_override = case when ${has("walkin_uplift_override")} then ${v.walkin_uplift_override ?? null}::numeric else walkin_uplift_override end,
    identified_to_reg_override = case when ${has("identified_to_reg_override")} then ${v.identified_to_reg_override ?? null}::numeric else identified_to_reg_override end,
    stretch_show_rate_uplift_pp = coalesce(${v.stretch_show_rate_uplift_pp ?? null}::numeric, stretch_show_rate_uplift_pp),
    audiences = case when ${has("audiences")} then ${sql.json((v.audiences ?? []) as never)} else audiences end,
    city_sources = case when ${has("city_sources")} then ${sql.json((v.city_sources ?? []) as never)} else city_sources end
    where id = 1`;
  await log("user", "scenario", "1", "update", `Updated scenario assumptions: ${Object.keys(v).join(", ")}`);
}

// ------------------------------------------------------------------ activity / notifications
export async function recentActivity(limit = 30) {
  const sql = getSql();
  return sql<{ id: number; occurred_at: string; actor: string; entity: string; entity_id: string | null; action: string; summary: string }[]>`
    select id, occurred_at::text, actor, entity, entity_id, action, summary from activity_log order by occurred_at desc, id desc limit ${limit}`;
}
