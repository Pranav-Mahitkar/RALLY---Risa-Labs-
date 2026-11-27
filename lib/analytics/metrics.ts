import { getSql } from "../db";
import { addDays, daysBetween, getEventMeta, makeSnapshot, type EventMeta, type Snapshot } from "./snapshot";

/**
 * RALLY metric layer — the single source of truth for every number shown in
 * the dashboard, campaign pages, strategy PDF and the Gemini analyst tools.
 *
 * Definitions (all respect the snapshot cutoff; see snapshot.ts):
 * - Identified external people: distinct people.person_id with person_type =
 *   'external' and first_seen_at before the cutoff.
 * - Registrants: distinct external person_id with ≥1 registration created
 *   before the cutoff (any status). Status versions never add people.
 * - Latest status: per registration_id, the registration_history row with the
 *   greatest (effective_at, history_id) before the cutoff.
 * - Confirmed registrants: distinct external people with a registration whose
 *   latest status is 'confirmed'. Active = latest status is not 'cancelled'.
 * - Verified attendees: distinct external person_id with a check-in where
 *   result = 'admitted' AND verification = 'verified' before the cutoff.
 *   Duplicate event_ids are collapsed at import; repeat admissions are one person.
 * - Spend: sum of net posted marketing_spend_inr (credits negative) with
 *   activity_date <= snapshot date. Drafts are not in the source.
 * - Anonymous activity (impressions, clicks, reported reach, sessions,
 *   registration starts) are event counts, never unique people.
 * - Campaign attribution: people → first_campaign_id (first touch);
 *   registrations → registrations.campaign_id (recorded acquisition source);
 *   attendees → checkins.campaign_id (recorded source on the admission).
 *   Attribution is a recorded relationship, not incremental causal impact.
 */

export const ratio = (n: number | null | undefined, d: number | null | undefined): number | null =>
  n == null || d == null || d === 0 ? null : n / d;

export type Targets = {
  target_id: string;
  target_version: string;
  effective_at: string;
  identified_external_people_goal: number;
  registration_goal: number;
  unique_external_visitors_goal: number;
  marketing_budget_inr: number;
  origin: "source" | "app";
};

export type CoreCounts = {
  identified: number;
  registrants: number;
  confirmed: number;
  active: number;
  attendees: number;
  registered_attendees: number;
  walkin_attendees: number;
  spend: number;
};

export async function getEffectiveTargets(snap: Snapshot): Promise<Targets | null> {
  const sql = getSql();
  const rows = await sql<Targets[]>`
    select target_id, target_version, to_char(effective_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI') as effective_at,
      identified_external_people_goal::int, registration_goal::int, unique_external_visitors_goal::int,
      marketing_budget_inr::float8 as marketing_budget_inr, origin
    from target_versions where effective_at < ${snap.cutoff}::timestamptz
    order by effective_at desc, target_id desc limit 1`;
  return rows[0] ?? null;
}

export async function getTargetHistory(): Promise<(Targets & { note: string | null; edited_at: string | null })[]> {
  const sql = getSql();
  return sql`
    select target_id, target_version, to_char(effective_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI') as effective_at,
      identified_external_people_goal::int, registration_goal::int, unique_external_visitors_goal::int,
      marketing_budget_inr::float8 as marketing_budget_inr, origin, note, edited_at::text
    from target_versions order by effective_at, target_id`;
}

export async function getCoreCounts(snap: Snapshot): Promise<CoreCounts> {
  const sql = getSql();
  const [r] = await sql<CoreCounts[]>`
    with ext as (select person_id, first_seen_at from people where person_type = 'external'),
    reg as (
      select r.registration_id, r.person_id from registrations r join ext using (person_id)
      where r.registered_at < ${snap.cutoff}::timestamptz),
    latest as (
      select distinct on (h.registration_id) h.registration_id, h.status
      from registration_history h join reg using (registration_id)
      where h.effective_at < ${snap.cutoff}::timestamptz
      order by h.registration_id, h.effective_at desc, h.history_id desc),
    att as (
      select distinct c.person_id from checkins c join ext using (person_id)
      where c.occurred_at < ${snap.cutoff}::timestamptz and c.result = 'admitted' and c.verification = 'verified')
    select
      (select count(*) from ext where first_seen_at < ${snap.cutoff}::timestamptz)::int as identified,
      (select count(distinct person_id) from reg)::int as registrants,
      (select count(distinct reg.person_id) from reg join latest using (registration_id) where latest.status = 'confirmed')::int as confirmed,
      (select count(distinct reg.person_id) from reg left join latest using (registration_id) where coalesce(latest.status, 'interested') <> 'cancelled')::int as active,
      (select count(*) from att)::int as attendees,
      (select count(*) from att where person_id in (select person_id from reg))::int as registered_attendees,
      (select count(*) from att where person_id not in (select person_id from reg))::int as walkin_attendees,
      (select coalesce(sum(marketing_spend_inr), 0) from marketing_daily where activity_date <= ${snap.asOf}::date)::float8 as spend`;
  return r;
}

// ------------------------------------------------------------------ snapshot
export type Kpi = {
  key: string;
  label: string;
  value: number;
  target: number | null;
  progress: number | null;
  diff: number | null;
  unit: "people" | "inr" | "pct";
  /** value 7 days earlier, for trend */
  prior7: number | null;
  /** expected value today under linear pacing to the event (assumption) */
  expected: number | null;
  definition: string;
};

export type GrowthSnapshot = {
  snapshot: Snapshot;
  event: EventMeta | null;
  targets: Targets | null;
  counts: CoreCounts;
  kpis: Kpi[];
  pacing: { elapsedShare: number; startDate: string; endDate: string; note: string };
};

/** Linear pacing assumption: share of the acquisition window elapsed at the snapshot. */
export function pacingShare(asOf: string, start: string, end: string): number {
  const total = daysBetween(start, end);
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, daysBetween(start, asOf) / total));
}

export async function getGrowthSnapshot(asOf: string): Promise<GrowthSnapshot> {
  const snap = makeSnapshot(asOf);
  const prior = makeSnapshot(addDays(asOf, -7));
  const [event, targets, counts, before] = await Promise.all([
    getEventMeta(), getEffectiveTargets(snap), getCoreCounts(snap), getCoreCounts(prior),
  ]);
  const start = event?.history_start ?? asOf;
  const regEnd = event?.event_start_date ?? asOf;
  const spendEnd = event?.campaign_end_date ?? asOf;
  const share = pacingShare(asOf, start, regEnd);
  const spendShare = pacingShare(asOf, start, spendEnd);
  const budget = targets?.marketing_budget_inr ?? null;
  const mk = (k: Omit<Kpi, "progress" | "diff">): Kpi => ({
    ...k,
    progress: k.target ? k.value / k.target : null,
    diff: k.target != null ? k.value - k.target : null,
  });
  const kpis: Kpi[] = [
    mk({ key: "verified_attendees", label: "Verified external attendees", value: counts.attendees, target: targets?.unique_external_visitors_goal ?? null, unit: "people", prior7: before.attendees, expected: null,
      definition: "Distinct external people with an admitted + verified check-in. Repeat admissions count once; denied, pending and unverified records are excluded." }),
    mk({ key: "registrants", label: "Registrations", value: counts.registrants, target: targets?.registration_goal ?? null, unit: "people", prior7: before.registrants, expected: targets ? Math.round(targets.registration_goal * share) : null,
      definition: "Distinct external people with at least one registration (any status). Status changes never add people." }),
    mk({ key: "identified", label: "Identified external people", value: counts.identified, target: targets?.identified_external_people_goal ?? null, unit: "people", prior7: before.identified, expected: targets ? Math.round(targets.identified_external_people_goal * share) : null,
      definition: "Distinct external person_id first seen on or before the snapshot. Internal, staff and test identities are excluded." }),
    mk({ key: "spend", label: "Marketing spend", value: counts.spend, target: budget, unit: "inr", prior7: before.spend, expected: budget != null ? Math.round(budget * spendShare) : null,
      definition: "Net posted marketing spend in INR, including vendor credits (negative). Drafts are not in the source." }),
    { key: "remaining_budget", label: "Remaining budget", value: budget != null ? budget - counts.spend : 0, target: budget, unit: "inr",
      progress: budget ? (budget - counts.spend) / budget : null, diff: null, prior7: budget != null ? budget - before.spend : null, expected: null,
      definition: "Effective approved marketing budget minus net posted spend." },
    { key: "attendance_achievement", label: "Attendance goal achievement", value: targets ? counts.attendees / targets.unique_external_visitors_goal : 0,
      target: 1, unit: "pct", progress: targets ? counts.attendees / targets.unique_external_visitors_goal : null,
      diff: targets ? counts.attendees - targets.unique_external_visitors_goal : null,
      prior7: targets ? before.attendees / targets.unique_external_visitors_goal : null, expected: null,
      definition: "Verified external attendees ÷ effective verified-visitor goal." },
  ];
  return {
    snapshot: snap, event, targets, counts, kpis,
    pacing: { elapsedShare: share, startDate: start, endDate: regEnd, note: "Expected-to-date values assume linear progress from the first covered day to the event start (an assumption, not a source plan)." },
  };
}

// ------------------------------------------------------------------ funnel
export type FunnelStage = {
  key: string;
  label: string;
  value: number;
  kind: "anonymous" | "people";
  note: string;
};
export type FunnelStep = { from: string; to: string; rate: number | null; numerator: number; denominator: number; label: string };
export type FunnelMetrics = {
  snapshot: Snapshot;
  anonymous: FunnelStage[];
  people: FunnelStage[];
  steps: FunnelStep[];
  bottleneck: FunnelStep | null;
  extras: { identified_registration_starters: number; walkin_attendees: number; registered_attendees: number; confirmed: number; active: number };
};

export async function getFunnelMetrics(asOf: string): Promise<FunnelMetrics> {
  const snap = makeSnapshot(asOf);
  const sql = getSql();
  const [counts, [m]] = await Promise.all([
    getCoreCounts(snap),
    sql<{ impressions: number; clicks: number; reach: number; sessions: number; starts: number; id_starters: number }[]>`
      select coalesce(sum(impressions),0)::float8 as impressions, coalesce(sum(clicks),0)::float8 as clicks,
        coalesce(sum(reported_reach),0)::float8 as reach, coalesce(sum(landing_page_sessions),0)::float8 as sessions,
        coalesce(sum(registration_starts),0)::float8 as starts,
        (select count(distinct i.person_id) from interactions i join people p using (person_id)
          where p.person_type = 'external' and i.event_type = 'registration_start' and i.occurred_at < ${snap.cutoff}::timestamptz)::int as id_starters
      from marketing_daily where activity_date <= ${snap.asOf}::date`,
  ]);
  const anonymous: FunnelStage[] = [
    { key: "impressions", label: "Impressions", value: m.impressions, kind: "anonymous", note: "Daily reported impression events. Not people." },
    { key: "reach", label: "Reported reach (summed)", value: m.reach, kind: "anonymous", note: "Platform daily reach summed across days. Cross-day overlap unknown, so this is NOT unique people." },
    { key: "clicks", label: "Clicks", value: m.clicks, kind: "anonymous", note: "Click events. Not people, not registrations." },
    { key: "sessions", label: "Landing-page sessions", value: m.sessions, kind: "anonymous", note: "Anonymous sessions, including repeat visits." },
    { key: "starts", label: "Registration starts", value: m.starts, kind: "anonymous", note: "Anonymous form-start events. Not completed registrations." },
  ];
  const people: FunnelStage[] = [
    { key: "identified", label: "Identified external people", value: counts.identified, kind: "people", note: "Distinct external person_id." },
    { key: "registrants", label: "Distinct external registrants", value: counts.registrants, kind: "people", note: "Distinct people with ≥1 registration." },
    { key: "attendees", label: "Distinct verified external attendees", value: counts.attendees, kind: "people", note: `Admitted + verified. Includes ${counts.walkin_attendees} walk-ins without a registration.` },
  ];
  const step = (from: string, to: string, n: number, d: number, label: string): FunnelStep => ({ from, to, numerator: n, denominator: d, rate: ratio(n, d), label });
  const steps: FunnelStep[] = [
    step("impressions", "clicks", m.clicks, m.impressions, "Click-through rate (clicks ÷ impressions)"),
    step("clicks", "sessions", m.sessions, m.clicks, "Sessions per click (sessions ÷ clicks)"),
    step("sessions", "starts", m.starts, m.sessions, "Form-start rate (starts ÷ sessions)"),
    step("identified", "registrants", counts.registrants, counts.identified, "Identified → registered (registrants ÷ identified external people)"),
    step("registrants", "attendees", counts.registered_attendees, counts.registrants, "Registered → verified attendance (registrants who were admitted ÷ registrants)"),
  ];
  const peopleSteps = steps.slice(3).filter((s) => s.denominator > 0 && s.rate != null);
  const bottleneck = peopleSteps.length
    ? peopleSteps.reduce((a, b) => (b.denominator - b.numerator > a.denominator - a.numerator ? b : a))
    : null;
  return {
    snapshot: snap, anonymous, people, steps, bottleneck,
    extras: { identified_registration_starters: m.id_starters, walkin_attendees: counts.walkin_attendees, registered_attendees: counts.registered_attendees, confirmed: counts.confirmed, active: counts.active },
  };
}

// ------------------------------------------------------------------ status
export type StatusBreakdown = {
  snapshot: Snapshot;
  rows: { status: string; registrations: number; people: number }[];
  total_registrations: number;
  distinct_people: number;
};

export async function getRegistrationStatusBreakdown(asOf: string): Promise<StatusBreakdown> {
  const snap = makeSnapshot(asOf);
  const sql = getSql();
  const rows = await sql<{ status: string; registrations: number; people: number }[]>`
    with reg as (
      select r.registration_id, r.person_id from registrations r join people p using (person_id)
      where p.person_type = 'external' and r.registered_at < ${snap.cutoff}::timestamptz),
    latest as (
      select distinct on (h.registration_id) h.registration_id, h.status from registration_history h join reg using (registration_id)
      where h.effective_at < ${snap.cutoff}::timestamptz order by h.registration_id, h.effective_at desc, h.history_id desc)
    select coalesce(l.status, 'no status yet') as status, count(*)::int as registrations, count(distinct reg.person_id)::int as people
    from reg left join latest l using (registration_id) group by 1
    order by array_position(array['confirmed','interested','waitlisted','cancelled','no status yet'], coalesce(l.status, 'no status yet'))`;
  const [t] = await sql<{ total: number; people: number }[]>`
    select count(*)::int as total, count(distinct r.person_id)::int as people from registrations r join people p using (person_id)
    where p.person_type = 'external' and r.registered_at < ${snap.cutoff}::timestamptz`;
  return { snapshot: snap, rows, total_registrations: t.total, distinct_people: t.people };
}

// ------------------------------------------------------------------ campaigns
export type CampaignMetrics = {
  campaign_id: string;
  campaign_name: string;
  channel: string;
  owner_id: string | null;
  owner_name: string | null;
  status: string;
  origin: string;
  target_audience: string | null;
  objective: string | null;
  planned_start: string | null;
  planned_end: string | null;
  budget_inr: number | null;
  registration_goal: number | null;
  attendee_goal: number | null;
  // anonymous activity
  impressions: number;
  clicks: number;
  reported_reach: number;
  sessions: number;
  registration_starts: number;
  spend: number;
  credits: number;
  activity_days: number;
  last_activity: string | null;
  // people-level, attributed
  identified: number;
  identified_starters: number;
  registrants: number;
  confirmed: number;
  cancelled: number;
  waitlisted: number;
  attendees: number;
  // derived
  ctr: number | null;
  click_to_start: number | null;
  session_to_start: number | null;
  starter_to_registrant: number | null;
  identified_to_registrant: number | null;
  registration_to_attendance: number | null;
  cost_per_registration: number | null;
  cost_per_attendee: number | null;
  budget_used: number | null;
  phase: "planned" | "live" | "ended" | "unscheduled";
};

export async function getCampaignMetrics(opts: { asOf: string; from?: string | null; campaignIds?: string[] | null }): Promise<CampaignMetrics[]> {
  const snap = makeSnapshot(opts.asOf);
  const sql = getSql();
  const from = opts.from ?? null;
  const fromTs = from ? `${from}T00:00:00+05:30` : null;
  const ids = opts.campaignIds && opts.campaignIds.length ? opts.campaignIds : null;
  const rows = await sql<Omit<CampaignMetrics, "ctr" | "click_to_start" | "session_to_start" | "starter_to_registrant" | "identified_to_registrant" | "registration_to_attendance" | "cost_per_registration" | "cost_per_attendee" | "budget_used" | "phase">[]>`
    with ext as (select person_id from people where person_type = 'external'),
    md as (
      select campaign_id, sum(impressions)::float8 as impressions, sum(clicks)::float8 as clicks, sum(reported_reach)::float8 as reported_reach,
        sum(landing_page_sessions)::float8 as sessions, sum(registration_starts)::float8 as registration_starts,
        sum(marketing_spend_inr)::float8 as spend, coalesce(sum(marketing_spend_inr) filter (where marketing_spend_inr < 0), 0)::float8 as credits,
        count(distinct activity_date)::int as activity_days, max(activity_date)::text as last_activity
      from marketing_daily
      where activity_date <= ${snap.asOf}::date and (${from}::date is null or activity_date >= ${from}::date)
      group by campaign_id),
    idp as (
      select first_campaign_id as campaign_id, count(*)::int as identified from people
      where person_type = 'external' and first_seen_at < ${snap.cutoff}::timestamptz
        and (${fromTs}::timestamptz is null or first_seen_at >= ${fromTs}::timestamptz)
      group by 1),
    starters as (
      select i.campaign_id, count(distinct i.person_id)::int as identified_starters from interactions i join ext using (person_id)
      where i.event_type = 'registration_start' and i.occurred_at < ${snap.cutoff}::timestamptz
        and (${fromTs}::timestamptz is null or i.occurred_at >= ${fromTs}::timestamptz)
      group by 1),
    reg as (
      select r.registration_id, r.person_id, r.campaign_id from registrations r join ext using (person_id)
      where r.registered_at < ${snap.cutoff}::timestamptz and (${fromTs}::timestamptz is null or r.registered_at >= ${fromTs}::timestamptz)),
    latest as (
      select distinct on (h.registration_id) h.registration_id, h.status from registration_history h join reg using (registration_id)
      where h.effective_at < ${snap.cutoff}::timestamptz order by h.registration_id, h.effective_at desc, h.history_id desc),
    regc as (
      select reg.campaign_id, count(distinct reg.person_id)::int as registrants,
        count(distinct reg.person_id) filter (where l.status = 'confirmed')::int as confirmed,
        count(distinct reg.person_id) filter (where l.status = 'cancelled')::int as cancelled,
        count(distinct reg.person_id) filter (where l.status = 'waitlisted')::int as waitlisted
      from reg left join latest l using (registration_id) group by 1),
    attc as (
      select c.campaign_id, count(distinct c.person_id)::int as attendees from checkins c join ext using (person_id)
      where c.result = 'admitted' and c.verification = 'verified' and c.occurred_at < ${snap.cutoff}::timestamptz
        and (${fromTs}::timestamptz is null or c.person_id in (select person_id from reg))
      group by 1)
    select c.campaign_id, c.campaign_name, c.channel, c.owner_id, tm.owner_name, c.status, c.origin, c.target_audience, c.objective,
      to_char(c.planned_start_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as planned_start,
      to_char(c.planned_end_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as planned_end,
      c.budget_inr::float8 as budget_inr, c.registration_goal, c.attendee_goal,
      coalesce(md.impressions,0) as impressions, coalesce(md.clicks,0) as clicks, coalesce(md.reported_reach,0) as reported_reach,
      coalesce(md.sessions,0) as sessions, coalesce(md.registration_starts,0) as registration_starts, coalesce(md.spend,0) as spend,
      coalesce(md.credits,0) as credits, coalesce(md.activity_days,0) as activity_days, md.last_activity,
      coalesce(idp.identified,0) as identified, coalesce(starters.identified_starters,0) as identified_starters,
      coalesce(regc.registrants,0) as registrants, coalesce(regc.confirmed,0) as confirmed, coalesce(regc.cancelled,0) as cancelled,
      coalesce(regc.waitlisted,0) as waitlisted, coalesce(attc.attendees,0) as attendees
    from campaigns c
      left join team_members tm on tm.owner_id = c.owner_id
      left join md using (campaign_id) left join idp using (campaign_id) left join starters using (campaign_id)
      left join regc using (campaign_id) left join attc using (campaign_id)
    where (${ids}::text[] is null or c.campaign_id = any(${ids}::text[]))
    order by c.campaign_id`;
  return rows.map((r) => {
    const phase: CampaignMetrics["phase"] = !r.planned_start ? "unscheduled"
      : snap.asOf < r.planned_start ? "planned" : r.planned_end && snap.asOf > r.planned_end ? "ended" : "live";
    return {
      ...r,
      ctr: ratio(r.clicks, r.impressions),
      click_to_start: ratio(r.registration_starts, r.clicks),
      session_to_start: ratio(r.registration_starts, r.sessions),
      starter_to_registrant: ratio(r.registrants, r.identified_starters),
      identified_to_registrant: ratio(r.registrants, r.identified),
      registration_to_attendance: ratio(r.attendees, r.registrants),
      cost_per_registration: r.registrants > 0 ? r.spend / r.registrants : null,
      cost_per_attendee: r.attendees > 0 ? r.spend / r.attendees : null,
      budget_used: r.budget_inr ? r.spend / r.budget_inr : null,
      phase,
    };
  });
}

/** Portfolio totals across campaigns, computed from the same campaign rows. */
export function portfolioTotals(rows: CampaignMetrics[]) {
  const s = (k: keyof CampaignMetrics) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const spend = s("spend"), registrants = s("registrants"), attendees = s("attendees");
  return {
    spend, registrants, attendees, identified: s("identified"), clicks: s("clicks"), impressions: s("impressions"),
    starts: s("registration_starts"), sessions: s("sessions"), identified_starters: s("identified_starters"),
    cost_per_registration: registrants ? spend / registrants : null,
    cost_per_attendee: attendees ? spend / attendees : null,
    registration_to_attendance: ratio(attendees, registrants),
    click_to_start: ratio(s("registration_starts"), s("clicks")),
    starter_to_registrant: ratio(registrants, s("identified_starters")),
  };
}

export type CompareFilters = {
  campaignIds?: string[];
  channels?: string[];
  sortBy?: "cost_per_registration" | "cost_per_attendee" | "registrants" | "attendees" | "spend" | "registration_to_attendance" | "click_to_start" | "starter_to_registrant" | "ctr";
  direction?: "asc" | "desc";
  from?: string | null;
};

export async function compareCampaigns(filters: CompareFilters, asOf: string) {
  let rows = await getCampaignMetrics({ asOf, from: filters.from, campaignIds: filters.campaignIds });
  if (filters.channels?.length) rows = rows.filter((r) => filters.channels!.includes(r.channel));
  const key = filters.sortBy ?? "cost_per_attendee";
  const dir = filters.direction ?? (key.startsWith("cost") ? "asc" : "desc");
  rows.sort((a, b) => {
    const av = a[key] as number | null, bv = b[key] as number | null;
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    return dir === "asc" ? av - bv : bv - av;
  });
  return { snapshot: makeSnapshot(asOf), sortBy: key, direction: dir, campaigns: rows, portfolio: portfolioTotals(rows) };
}

// ------------------------------------------------------------------ trends
export type TrendPoint = {
  day: string;
  identified: number; registrants: number; attendees: number;
  spend: number; impressions: number; clicks: number; sessions: number; starts: number;
  cum_identified: number; cum_registrants: number; cum_attendees: number; cum_spend: number;
  goal_identified: number | null; goal_registrants: number | null; goal_attendees: number | null; budget: number | null;
};

export async function getDailyTrend(asOf: string, campaignId?: string | null, startOverride?: string): Promise<TrendPoint[]> {
  const snap = makeSnapshot(asOf);
  const meta = await getEventMeta();
  const start = startOverride ?? meta?.history_start ?? addDays(asOf, -90);
  if (asOf < start) return [];
  const cid = campaignId ?? null;
  const sql = getSql();
  return sql<TrendPoint[]>`
    with days as (select d::date as day from generate_series(${start}::date, ${snap.asOf}::date, interval '1 day') d),
    ext as (select person_id from people where person_type = 'external'),
    idd as (
      select (first_seen_at at time zone 'Asia/Kolkata')::date as day, count(*)::int as n from people
      where person_type = 'external' and first_seen_at < ${snap.cutoff}::timestamptz and (${cid}::text is null or first_campaign_id = ${cid})
      group by 1),
    regd as (
      select (f at time zone 'Asia/Kolkata')::date as day, count(*)::int as n from (
        select r.person_id, min(r.registered_at) as f from registrations r join ext using (person_id)
        where r.registered_at < ${snap.cutoff}::timestamptz and (${cid}::text is null or r.campaign_id = ${cid})
        group by r.person_id) x group by 1),
    attd as (
      select (f at time zone 'Asia/Kolkata')::date as day, count(*)::int as n from (
        select c.person_id, min(c.occurred_at) as f from checkins c join ext using (person_id)
        where c.result = 'admitted' and c.verification = 'verified' and c.occurred_at < ${snap.cutoff}::timestamptz
          and (${cid}::text is null or c.campaign_id = ${cid})
        group by c.person_id) x group by 1),
    mdd as (
      select activity_date as day, sum(marketing_spend_inr)::float8 as spend, sum(impressions)::float8 as impressions,
        sum(clicks)::float8 as clicks, sum(landing_page_sessions)::float8 as sessions, sum(registration_starts)::float8 as starts
      from marketing_daily where activity_date <= ${snap.asOf}::date and (${cid}::text is null or campaign_id = ${cid}) group by 1),
    base as (
      select days.day, coalesce(idd.n,0) as identified, coalesce(regd.n,0) as registrants, coalesce(attd.n,0) as attendees,
        coalesce(mdd.spend,0) as spend, coalesce(mdd.impressions,0) as impressions, coalesce(mdd.clicks,0) as clicks,
        coalesce(mdd.sessions,0) as sessions, coalesce(mdd.starts,0) as starts
      from days left join idd using (day) left join regd using (day) left join attd using (day) left join mdd using (day)),
    pre as (
      select
        (select count(*) from people where person_type='external' and first_seen_at < (${start}::date)::timestamp at time zone 'Asia/Kolkata' and (${cid}::text is null or first_campaign_id = ${cid}))::int as pi,
        (select coalesce(sum(marketing_spend_inr),0) from marketing_daily where activity_date < ${start}::date and (${cid}::text is null or campaign_id = ${cid}))::float8 as ps)
    select to_char(b.day, 'YYYY-MM-DD') as day, b.identified, b.registrants, b.attendees, b.spend, b.impressions, b.clicks, b.sessions, b.starts,
      (pre.pi + sum(b.identified) over w)::int as cum_identified,
      (sum(b.registrants) over w)::int as cum_registrants,
      (sum(b.attendees) over w)::int as cum_attendees,
      (pre.ps + sum(b.spend) over w)::float8 as cum_spend,
      t.identified_external_people_goal as goal_identified, t.registration_goal as goal_registrants,
      t.unique_external_visitors_goal as goal_attendees, t.marketing_budget_inr::float8 as budget
    from base b cross join pre
    left join lateral (
      select * from target_versions tv where tv.effective_at < ((b.day + 1)::timestamp at time zone 'Asia/Kolkata')
      order by tv.effective_at desc limit 1) t on ${cid}::text is null
    window w as (order by b.day rows between unbounded preceding and current row)
    order by b.day`;
}

// ------------------------------------------------------------------ budget
export type BudgetPerformance = {
  snapshot: Snapshot;
  budget: number | null;
  target_version: string | null;
  spent: number;
  remaining: number | null;
  used_share: number | null;
  credits_total: number;
  credit_rows: number;
  spend_last_7: number;
  spend_prev_7: number;
  daily_run_rate_14: number;
  days_to_campaign_end: number;
  projected_total: number;
  projected_variance: number | null;
  expected_to_date: number | null;
  pacing_variance: number | null;
  allocated_to_campaigns: number;
  campaigns_without_budget: number;
  by_campaign: { campaign_id: string; campaign_name: string; spend: number; budget_inr: number | null; share_of_spend: number | null; budget_used: number | null }[];
};

export async function getBudgetPerformance(asOf: string): Promise<BudgetPerformance> {
  const snap = makeSnapshot(asOf);
  const sql = getSql();
  const [meta, targets, camps] = await Promise.all([getEventMeta(), getEffectiveTargets(snap), getCampaignMetrics({ asOf })]);
  const [w] = await sql<{ spent: number; credits: number; credit_rows: number; l7: number; p7: number; l14: number }[]>`
    select coalesce(sum(marketing_spend_inr),0)::float8 as spent,
      coalesce(sum(marketing_spend_inr) filter (where marketing_spend_inr < 0),0)::float8 as credits,
      count(*) filter (where marketing_spend_inr < 0)::int as credit_rows,
      coalesce(sum(marketing_spend_inr) filter (where activity_date > ${snap.asOf}::date - 7),0)::float8 as l7,
      coalesce(sum(marketing_spend_inr) filter (where activity_date > ${snap.asOf}::date - 14 and activity_date <= ${snap.asOf}::date - 7),0)::float8 as p7,
      coalesce(sum(marketing_spend_inr) filter (where activity_date > ${snap.asOf}::date - 14),0)::float8 as l14
    from marketing_daily where activity_date <= ${snap.asOf}::date`;
  const budget = targets?.marketing_budget_inr ?? null;
  const end = meta?.campaign_end_date ?? asOf;
  const daysLeft = Math.max(0, daysBetween(asOf, end));
  const runRate = w.l14 / 14;
  const projected = w.spent + runRate * daysLeft;
  const start = meta?.history_start ?? asOf;
  const expected = budget != null ? budget * pacingShare(asOf, start, end) : null;
  const allocated = camps.reduce((a, c) => a + (c.budget_inr ?? 0), 0);
  return {
    snapshot: snap, budget, target_version: targets?.target_version ?? null, spent: w.spent,
    remaining: budget != null ? budget - w.spent : null, used_share: budget ? w.spent / budget : null,
    credits_total: w.credits, credit_rows: w.credit_rows, spend_last_7: w.l7, spend_prev_7: w.p7,
    daily_run_rate_14: runRate, days_to_campaign_end: daysLeft, projected_total: projected,
    projected_variance: budget != null ? projected - budget : null,
    expected_to_date: expected, pacing_variance: expected != null ? w.spent - expected : null,
    allocated_to_campaigns: allocated, campaigns_without_budget: camps.filter((c) => c.budget_inr == null).length,
    by_campaign: camps.map((c) => ({ campaign_id: c.campaign_id, campaign_name: c.campaign_name, spend: c.spend, budget_inr: c.budget_inr, share_of_spend: ratio(c.spend, w.spent), budget_used: c.budget_used })),
  };
}

// ------------------------------------------------------------------ underperformance
export type CampaignFlag = { campaign_id: string; campaign_name: string; metric: string; value: number; benchmark: number; severity: "high" | "medium"; explanation: string };

export async function getUnderperformingCampaigns(asOf: string) {
  const rows = await getCampaignMetrics({ asOf });
  const active = rows.filter((r) => r.spend > 0 || r.registrants > 0);
  const tot = portfolioTotals(active);
  const flags: CampaignFlag[] = [];
  for (const r of active) {
    if (r.cost_per_attendee != null && tot.cost_per_attendee && r.cost_per_attendee > tot.cost_per_attendee * 1.4)
      flags.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, metric: "cost_per_attendee", value: r.cost_per_attendee, benchmark: tot.cost_per_attendee,
        severity: r.cost_per_attendee > tot.cost_per_attendee * 2 ? "high" : "medium",
        explanation: `Cost per attributed verified attendee is ${(r.cost_per_attendee / tot.cost_per_attendee).toFixed(1)}× the campaign-attributed average.` });
    if (r.cost_per_registration != null && tot.cost_per_registration && r.cost_per_registration > tot.cost_per_registration * 1.4)
      flags.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, metric: "cost_per_registration", value: r.cost_per_registration, benchmark: tot.cost_per_registration,
        severity: r.cost_per_registration > tot.cost_per_registration * 2 ? "high" : "medium",
        explanation: `Cost per attributed registrant is ${(r.cost_per_registration / tot.cost_per_registration).toFixed(1)}× the campaign-attributed average.` });
    if (r.registration_to_attendance != null && tot.registration_to_attendance && r.registrants >= 30 && r.registration_to_attendance < tot.registration_to_attendance - 0.1)
      flags.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, metric: "registration_to_attendance", value: r.registration_to_attendance, benchmark: tot.registration_to_attendance,
        severity: r.registration_to_attendance < tot.registration_to_attendance - 0.2 ? "high" : "medium",
        explanation: `Only ${(r.registration_to_attendance * 100).toFixed(1)}% of attributed registrants have a verified admission, vs ${(tot.registration_to_attendance * 100).toFixed(1)}% across campaigns.` });
    if (r.click_to_start != null && tot.click_to_start && r.clicks >= 500 && r.click_to_start < tot.click_to_start * 0.7)
      flags.push({ campaign_id: r.campaign_id, campaign_name: r.campaign_name, metric: "click_to_start", value: r.click_to_start, benchmark: tot.click_to_start, severity: "medium",
        explanation: `Anonymous registration starts per click are ${(r.click_to_start * 100).toFixed(1)}% vs ${(tot.click_to_start * 100).toFixed(1)}% overall (event counts, not people).` });
  }
  return { snapshot: makeSnapshot(asOf), portfolio: tot, flags: flags.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1)) };
}
