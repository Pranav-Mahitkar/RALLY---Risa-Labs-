import { getSql } from "../db";
import { makeSnapshot } from "./snapshot";

/** Fields and questions the supplied dataset cannot answer. Used by the UI and the AI analyst to refuse honestly. */
export const NOT_IN_DATASET = [
  "Attendee demographics (age, gender, college, year of study, home locality)",
  "Ticket prices, revenue, sponsorship income or on-site spending",
  "Physical venue capacity or footfall limits",
  "Unique people reached by ads (platform reach is daily and not de-duplicated)",
  "Incremental / causal lift of any campaign (no holdout or experiment data in the source)",
  "Satisfaction, NPS, session-level attendance inside the venue, or dwell time",
  "Competitor events, weather, or exam calendars",
  "Creative-level or ad-set-level performance (data is campaign × day only)",
  "Costs other than posted marketing spend (staff time, venue, production, tax)",
];

export type DataQualityReport = {
  snapshot: ReturnType<typeof makeSnapshot>;
  lastImport: { id: string; status: string; finished_at: string | null; file_name: string; duplicates: Record<string, { identical: number; conflicting: number; ids: string[] }>; errors: { sheet: string; id?: string; message: string }[]; validations: { check: string; ok: boolean; expected: string; actual: string }[] } | null;
  checkins: { total_events: number; admitted_verified_external_events: number; distinct_verified_external: number; repeat_admissions: number; denied: number; pending_or_unverified: number; non_external_admitted: number; unattributed_events: number; walkin_attendees: number };
  registrations: { internal_registrations_excluded: number; identified_without_registration: number; registrations_without_status: number };
  spend: { credit_rows: number; credit_total: number; ledger_adjustment_rows: number };
  campaigns: { without_budget: number; app_created: number };
  edits: { edited_source_rows: number; app_created_rows: number };
  caveats: string[];
  not_in_dataset: string[];
};

export async function getDataQualityReport(asOf: string): Promise<DataQualityReport> {
  const snap = makeSnapshot(asOf);
  const sql = getSql();
  const [imp] = await sql`
    select id, status, finished_at::text, file_name, duplicates, errors, validations from import_runs
    where status <> 'running' order by started_at desc limit 1`;
  const [c] = await sql<DataQualityReport["checkins"][]>`
    with ch as (select c.*, p.person_type from checkins c join people p using (person_id) where c.occurred_at < ${snap.cutoff}::timestamptz),
    reg as (select distinct person_id from registrations where registered_at < ${snap.cutoff}::timestamptz)
    select count(*)::int as total_events,
      count(*) filter (where result='admitted' and verification='verified' and person_type='external')::int as admitted_verified_external_events,
      count(distinct person_id) filter (where result='admitted' and verification='verified' and person_type='external')::int as distinct_verified_external,
      (count(*) filter (where result='admitted' and verification='verified' and person_type='external')
        - count(distinct person_id) filter (where result='admitted' and verification='verified' and person_type='external'))::int as repeat_admissions,
      count(*) filter (where result='denied')::int as denied,
      count(*) filter (where result='pending' or verification='unverified')::int as pending_or_unverified,
      count(*) filter (where result='admitted' and verification='verified' and person_type <> 'external')::int as non_external_admitted,
      count(*) filter (where campaign_id is null)::int as unattributed_events,
      count(distinct person_id) filter (where result='admitted' and verification='verified' and person_type='external' and person_id not in (select person_id from reg))::int as walkin_attendees
    from ch`;
  const [r] = await sql<DataQualityReport["registrations"][]>`
    select
      (select count(*) from registrations r join people p using (person_id) where p.person_type <> 'external' and r.registered_at < ${snap.cutoff}::timestamptz)::int as internal_registrations_excluded,
      (select count(*) from people p where p.person_type = 'external' and p.first_seen_at < ${snap.cutoff}::timestamptz
         and not exists (select 1 from registrations r where r.person_id = p.person_id and r.registered_at < ${snap.cutoff}::timestamptz))::int as identified_without_registration,
      (select count(*) from registrations r where r.registered_at < ${snap.cutoff}::timestamptz
         and not exists (select 1 from registration_history h where h.registration_id = r.registration_id and h.effective_at < ${snap.cutoff}::timestamptz))::int as registrations_without_status`;
  const [s] = await sql<DataQualityReport["spend"][]>`
    select count(*) filter (where marketing_spend_inr < 0)::int as credit_rows,
      coalesce(sum(marketing_spend_inr) filter (where marketing_spend_inr < 0), 0)::float8 as credit_total,
      count(*) filter (where platform = 'marketing ledger adjustment')::int as ledger_adjustment_rows
    from marketing_daily where activity_date <= ${snap.asOf}::date`;
  const [cm] = await sql<DataQualityReport["campaigns"][]>`
    select count(*) filter (where budget_inr is null)::int as without_budget, count(*) filter (where origin = 'app')::int as app_created from campaigns`;
  const [e] = await sql<DataQualityReport["edits"][]>`
    select ((select count(*) from campaigns where edited_at is not null) + (select count(*) from marketing_daily where edited_at is not null)
      + (select count(*) from target_versions where edited_at is not null) + (select count(*) from people where edited_at is not null))::int as edited_source_rows,
      ((select count(*) from marketing_daily where origin='app') + (select count(*) from target_versions where origin='app')
      + (select count(*) from people where origin='app') + (select count(*) from registrations where origin='app')
      + (select count(*) from registration_history where origin='app') + (select count(*) from checkins where origin='app')
      + (select count(*) from campaigns where origin='app'))::int as app_created_rows`;
  return {
    snapshot: snap,
    lastImport: (imp as unknown as DataQualityReport["lastImport"]) ?? null,
    checkins: c, registrations: r, spend: s, campaigns: cm, edits: e,
    caveats: [
      "Summed daily reported reach is not unique people — cross-day overlap is not supplied.",
      "Clicks, sessions and registration starts are anonymous event counts, not people or registrations.",
      "Campaign attribution is a recorded source relationship, not proof of incremental impact.",
      "Email opens and identified engagement do not prove attendance.",
      "People with no first campaign (walk-ins, event access) have unknown acquisition cost — not zero cost.",
    ],
    not_in_dataset: NOT_IN_DATASET,
  };
}
