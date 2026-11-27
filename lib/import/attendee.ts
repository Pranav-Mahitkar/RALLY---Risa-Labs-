import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import type postgres from "postgres";

/**
 * Attendee Dataset importer.
 *
 * - Reads the original XLSX workbook (no conversion step).
 * - Maps the workbook's actual worksheet columns to database columns.
 * - Preserves stable source IDs as primary keys.
 * - Collapses exact repeated source IDs (import retries) and reports them;
 *   a repeated ID with *different* content is reported as an error.
 * - Upserts source rows only. Rows created in the app (origin = 'app') are never
 *   touched, and source rows a user edited (edited_at not null) keep the edit.
 * - Records every run in import_runs with counts, duplicates, validations, errors.
 */

type Sql = ReturnType<typeof postgres>;
type Row = Record<string, unknown>;

export const ATTENDEE_EVENT_ID = "CF2025";

export type ImportIssue = { sheet: string; id?: string; message: string };
export type ImportValidation = { check: string; expected: string; actual: string; ok: boolean };
export type ImportResult = {
  runId: string;
  status: "succeeded" | "succeeded_with_warnings" | "failed";
  counts: Record<string, { rows: number; unique: number; upserted: number }>;
  duplicates: Record<string, { identical: number; conflicting: number; ids: string[] }>;
  validations: ImportValidation[];
  errors: ImportIssue[];
};

const SHEETS = {
  event: "Event",
  targets: "Targets",
  campaigns: "Campaigns",
  daily: "Daily Marketing",
  people: "People",
  interactions: "Interest and Engagement",
  registrations: "Registrations",
  history: "Registration History",
  checkins: "Check-ins",
} as const;

/** Values the brief says the target history must contain (validation only). */
const EXPECTED_TARGETS = [
  { version: "initial", identified: 3200, registrations: 2800, visitors: 1800, budget: 240000 },
  { version: "revised", identified: 3600, registrations: 3200, visitors: 2200, budget: 300000 },
];

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Workbook datetimes are typed Excel dates holding Asia/Kolkata wall-clock time.
 * ExcelJS returns them as JS Dates whose UTC fields equal that wall clock, so we
 * re-attach the +05:30 offset explicitly.
 */
function istTimestamp(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}T${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}+05:30`;
  }
  const s = String(v).trim();
  if (/[+-]\d\d:?\d\d$|Z$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/.test(s)) return s.replace(" ", "T") + (s.length === 10 ? "T00:00:00" : "") + "+05:30";
  return null;
}
function isoDate(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  const m = String(v).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}
const num = (v: unknown): number => {
  if (v == null || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,₹\s]/g, ""));
  return Number.isFinite(n) ? n : NaN;
};
const str = (v: unknown): string | null => (v == null || String(v).trim() === "" ? null : String(v).trim());
const bool = (v: unknown) => v === true || String(v).toLowerCase() === "true";

function cellValue(c: ExcelJS.Cell): unknown {
  const v = c.value as unknown;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const o = v as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    if ("result" in o) return o.result;
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if ("text" in o) return o.text;
  }
  return v;
}

function readSheet(wb: ExcelJS.Workbook, name: string): { header: string[]; rows: Row[] } {
  const ws = wb.getWorksheet(name);
  if (!ws) throw new Error(`Worksheet "${name}" not found in workbook`);
  const header: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: false }, (c, col) => (header[col - 1] = String(cellValue(c)).trim()));
  const rows: Row[] = [];
  ws.eachRow({ includeEmpty: false }, (r, idx) => {
    if (idx === 1) return;
    const o: Row = {};
    let any = false;
    header.forEach((h, i) => {
      if (!h) return;
      const v = cellValue(r.getCell(i + 1));
      if (v !== null && v !== undefined && v !== "") any = true;
      o[h] = v ?? null;
    });
    if (any) rows.push(o);
  });
  return { header, rows };
}

function stableStringify(o: Row) {
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k] instanceof Date ? (o[k] as Date).toISOString() : o[k]]));
}

/** Deduplicate by source ID. Identical repeats collapse; conflicting repeats keep the first and are reported. */
function dedupe(sheet: string, rows: Row[], idField: string, errors: ImportIssue[]) {
  const map = new Map<string, Row>();
  const sig = new Map<string, string>();
  const dupIds: string[] = [];
  let identical = 0, conflicting = 0;
  for (const r of rows) {
    const id = str(r[idField]);
    if (!id) { errors.push({ sheet, message: `Row without ${idField} skipped` }); continue; }
    const s = stableStringify(r);
    if (map.has(id)) {
      dupIds.push(id);
      if (sig.get(id) === s) identical++;
      else { conflicting++; errors.push({ sheet, id, message: `Repeated ${idField} with different values; kept first occurrence` }); }
      continue;
    }
    map.set(id, r); sig.set(id, s);
  }
  return { unique: [...map.values()], dup: { identical, conflicting, ids: [...new Set(dupIds)] } };
}

function jsonSafe(r: Row) {
  const o: Row = {};
  for (const [k, v] of Object.entries(r)) o[k] = v instanceof Date ? istTimestamp(v) : v;
  return o;
}

async function chunked<T>(items: T[], size: number, fn: (part: T[]) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += size) await fn(items.slice(i, i + size));
}

export async function importAttendeeWorkbook(
  sql: Sql,
  buffer: Buffer,
  opts: { fileName: string; triggeredBy?: "cli" | "app" },
): Promise<ImportResult> {
  const sha = createHash("sha256").update(buffer).digest("hex");
  const [run] = await sql<{ id: string }[]>`
    insert into import_runs (dataset, file_name, file_sha256, triggered_by)
    values ('attendee', ${opts.fileName}, ${sha}, ${opts.triggeredBy ?? "cli"}) returning id`;
  const errors: ImportIssue[] = [];
  const validations: ImportValidation[] = [];
  const counts: ImportResult["counts"] = {};
  const duplicates: ImportResult["duplicates"] = {};

  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);

    const sheets = Object.fromEntries(
      Object.entries(SHEETS).map(([k, name]) => [k, readSheet(wb, name)]),
    ) as Record<keyof typeof SHEETS, { header: string[]; rows: Row[] }>;

    // ------------------------------------------------ dedupe per entity
    const d = {
      daily: dedupe(SHEETS.daily, sheets.daily.rows, "activity_id", errors),
      people: dedupe(SHEETS.people, sheets.people.rows, "person_id", errors),
      interactions: dedupe(SHEETS.interactions, sheets.interactions.rows, "interaction_id", errors),
      registrations: dedupe(SHEETS.registrations, sheets.registrations.rows, "registration_id", errors),
      history: dedupe(SHEETS.history, sheets.history.rows, "history_id", errors),
      checkins: dedupe(SHEETS.checkins, sheets.checkins.rows, "event_id", errors),
      campaigns: dedupe(SHEETS.campaigns, sheets.campaigns.rows, "campaign_id", errors),
    };
    for (const [k, v] of Object.entries(d)) {
      duplicates[k] = v.dup;
      counts[k] = { rows: v.unique.length + v.dup.identical + v.dup.conflicting, unique: v.unique.length, upserted: 0 };
    }

    // ------------------------------------------------ referential checks
    const campaignIds = new Set(d.campaigns.unique.map((r) => String(r.campaign_id)));
    const personIds = new Set(d.people.unique.map((r) => String(r.person_id)));
    const regIds = new Set(d.registrations.unique.map((r) => String(r.registration_id)));
    const checkRef = (sheet: string, rows: Row[], field: string, set: Set<string>, idField: string, nullable = false) => {
      const bad = rows.filter((r) => { const v = str(r[field]); return v ? !set.has(v) : !nullable; });
      for (const r of bad.slice(0, 20)) errors.push({ sheet, id: String(r[idField]), message: `${field} "${r[field] ?? ""}" has no matching record` });
      return rows.filter((r) => !bad.includes(r));
    };
    const daily = checkRef(SHEETS.daily, d.daily.unique, "campaign_id", campaignIds, "activity_id");
    const people = checkRef(SHEETS.people, d.people.unique, "first_campaign_id", campaignIds, "person_id", true);
    const interactions = checkRef(SHEETS.interactions, checkRef(SHEETS.interactions, d.interactions.unique, "person_id", personIds, "interaction_id"), "campaign_id", campaignIds, "interaction_id", true);
    const registrations = checkRef(SHEETS.registrations, d.registrations.unique, "person_id", personIds, "registration_id");
    const history = checkRef(SHEETS.history, d.history.unique, "registration_id", regIds, "history_id");
    const checkins = checkRef(SHEETS.checkins, checkRef(SHEETS.checkins, d.checkins.unique, "person_id", personIds, "event_id"), "registration_id", regIds, "event_id", true);

    const enumCheck = (sheet: string, rows: Row[], field: string, allowed: string[], idField: string) => {
      for (const r of rows) if (!allowed.includes(String(r[field]))) errors.push({ sheet, id: String(r[idField]), message: `Unexpected ${field} "${r[field]}"` });
      return rows.filter((r) => allowed.includes(String(r[field])));
    };
    const peopleOk = enumCheck(SHEETS.people, people, "person_type", ["external", "internal", "staff", "test"], "person_id");
    const historyOk = enumCheck(SHEETS.history, history, "status", ["interested", "confirmed", "waitlisted", "cancelled"], "history_id");
    const checkinsOk = enumCheck(SHEETS.checkins, enumCheck(SHEETS.checkins, checkins, "result", ["admitted", "denied", "pending"], "event_id"), "verification", ["verified", "unverified"], "event_id");

    // spend must be whole INR
    for (const r of daily) if (!Number.isInteger(num(r.marketing_spend_inr))) errors.push({ sheet: SHEETS.daily, id: String(r.activity_id), message: "marketing_spend_inr is not whole INR" });

    // ------------------------------------------------ team dictionary
    const owners = new Map<string, string>();
    for (const list of [d.campaigns.unique, daily, peopleOk, interactions, registrations, historyOk, checkinsOk])
      for (const r of list) { const id = str(r.owner_id); const name = str(r.owner_name); if (id && name && !owners.has(id)) owners.set(id, name); }

    await sql.begin(async (tx) => {
      // event
      const ev = sheets.event.rows[0];
      if (!ev) throw new Error("Event sheet is empty");
      await tx`
        insert into events (event_id, event_name, history_start, history_end, event_starts_at, event_ends_at, timezone, currency, fictional)
        values (${ATTENDEE_EVENT_ID}, ${str(ev.event_name)}, ${isoDate(ev.history_start)}::date, ${isoDate(ev.history_end)}::date,
                ${istTimestamp(ev.event_starts_at)}::timestamptz, ${istTimestamp(ev.event_ends_at)}::timestamptz,
                ${str(ev.timezone) ?? "Asia/Kolkata"}, ${str(ev.currency) ?? "INR"}, ${bool(ev.fictional)})
        on conflict (event_id) do update set event_name = excluded.event_name, history_start = excluded.history_start,
          history_end = excluded.history_end, event_starts_at = excluded.event_starts_at, event_ends_at = excluded.event_ends_at,
          timezone = excluded.timezone, currency = excluded.currency, fictional = excluded.fictional, imported_at = now()`;

      // team members
      for (const [owner_id, owner_name] of owners)
        await tx`insert into team_members (owner_id, owner_name, origin) values (${owner_id}, ${owner_name}, 'source')
                 on conflict (owner_id) do update set owner_name = excluded.owner_name where team_members.origin = 'source'`;

      // targets (target_id derived from the effective timestamp — stable across imports)
      let tv = 0;
      for (const r of sheets.targets.rows) {
        const eff = istTimestamp(r.effective_at);
        if (!eff) { errors.push({ sheet: SHEETS.targets, message: "Target row without effective_at skipped" }); continue; }
        const id = "TV-" + eff.slice(0, 16).replace(/[-:]/g, "");
        await tx`
          insert into target_versions (target_id, effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr, target_version, origin, source_snapshot)
          values (${id}, ${eff}::timestamptz, ${num(r.identified_external_people_goal)}, ${num(r.registration_goal)}, ${num(r.unique_external_visitors_goal)},
                  ${num(r.marketing_budget_inr)}, ${str(r.target_version)}, 'source', ${tx.json(jsonSafe(r) as postgres.JSONValue)})
          on conflict (target_id) do update set effective_at = excluded.effective_at,
            identified_external_people_goal = excluded.identified_external_people_goal, registration_goal = excluded.registration_goal,
            unique_external_visitors_goal = excluded.unique_external_visitors_goal, marketing_budget_inr = excluded.marketing_budget_inr,
            target_version = excluded.target_version, source_snapshot = excluded.source_snapshot
          where target_versions.origin = 'source' and target_versions.edited_at is null`;
        tv++;
      }
      counts.targets = { rows: sheets.targets.rows.length, unique: tv, upserted: tv };

      // campaigns — only source columns are refreshed; planning fields stay untouched
      for (const r of d.campaigns.unique) {
        await tx`
          insert into campaigns (campaign_id, campaign_name, channel, target_audience, objective, owner_id, created_at, planned_start_at, planned_end_at, origin, source_snapshot)
          values (${str(r.campaign_id)}, ${str(r.campaign_name)}, ${str(r.channel)}, ${str(r.target_audience)}, ${str(r.objective)}, ${str(r.owner_id)},
                  ${istTimestamp(r.created_at)}::timestamptz, ${istTimestamp(r.planned_start_at)}::timestamptz, ${istTimestamp(r.planned_end_at)}::timestamptz,
                  'source', ${tx.json(jsonSafe(r) as postgres.JSONValue)})
          on conflict (campaign_id) do update set campaign_name = excluded.campaign_name, channel = excluded.channel,
            target_audience = excluded.target_audience, objective = excluded.objective, owner_id = excluded.owner_id,
            created_at = excluded.created_at, planned_start_at = excluded.planned_start_at, planned_end_at = excluded.planned_end_at,
            source_snapshot = excluded.source_snapshot
          where campaigns.origin = 'source' and campaigns.edited_at is null`;
      }
      counts.campaigns.upserted = d.campaigns.unique.length;

      // daily marketing
      const dailyRows = daily.map((r) => ({
        activity_id: str(r.activity_id), campaign_id: str(r.campaign_id), activity_date: isoDate(r.activity_date),
        impressions: num(r.impressions), clicks: num(r.clicks), reported_reach: num(r.reported_reach),
        landing_page_sessions: num(r.landing_page_sessions), registration_starts: num(r.registration_starts),
        marketing_spend_inr: Math.round(num(r.marketing_spend_inr)), platform: str(r.platform), origin: "source",
        source_snapshot: JSON.stringify(jsonSafe(r)),
      }));
      await chunked(dailyRows, 500, (part) => tx`
        insert into marketing_daily ${tx(part, "activity_id", "campaign_id", "activity_date", "impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr", "platform", "origin", "source_snapshot")}
        on conflict (activity_id) do update set campaign_id = excluded.campaign_id, activity_date = excluded.activity_date,
          impressions = excluded.impressions, clicks = excluded.clicks, reported_reach = excluded.reported_reach,
          landing_page_sessions = excluded.landing_page_sessions, registration_starts = excluded.registration_starts,
          marketing_spend_inr = excluded.marketing_spend_inr, platform = excluded.platform, source_snapshot = excluded.source_snapshot
        where marketing_daily.origin = 'source' and marketing_daily.edited_at is null`);
      await tx`update marketing_daily set source_snapshot = (source_snapshot #>> '{}')::jsonb where jsonb_typeof(source_snapshot) = 'string'`;
      counts.daily.upserted = dailyRows.length;

      // people
      const peopleRows = peopleOk.map((r) => ({
        person_id: str(r.person_id), person_name: str(r.person_name) ?? "(unnamed)", person_type: str(r.person_type),
        first_seen_at: istTimestamp(r.first_seen_at), first_touch_source: str(r.first_touch_source),
        first_campaign_id: str(r.first_campaign_id), owner_id: str(r.owner_id), origin: "source",
      }));
      await chunked(peopleRows, 1000, (part) => tx`
        insert into people ${tx(part, "person_id", "person_name", "person_type", "first_seen_at", "first_touch_source", "first_campaign_id", "owner_id", "origin")}
        on conflict (person_id) do update set person_name = excluded.person_name, person_type = excluded.person_type,
          first_seen_at = excluded.first_seen_at, first_touch_source = excluded.first_touch_source,
          first_campaign_id = excluded.first_campaign_id, owner_id = excluded.owner_id
        where people.origin = 'source' and people.edited_at is null`);
      counts.people.upserted = peopleRows.length;

      const intRows = interactions.map((r) => ({
        interaction_id: str(r.interaction_id), person_id: str(r.person_id), campaign_id: str(r.campaign_id),
        occurred_at: istTimestamp(r.occurred_at), event_type: str(r.event_type), detail: str(r.detail), origin: "source",
      }));
      await chunked(intRows, 1500, (part) => tx`
        insert into interactions ${tx(part, "interaction_id", "person_id", "campaign_id", "occurred_at", "event_type", "detail", "origin")}
        on conflict (interaction_id) do update set person_id = excluded.person_id, campaign_id = excluded.campaign_id,
          occurred_at = excluded.occurred_at, event_type = excluded.event_type, detail = excluded.detail
        where interactions.origin = 'source'`);
      counts.interactions.upserted = intRows.length;

      const regRows = registrations.map((r) => ({
        registration_id: str(r.registration_id), person_id: str(r.person_id), campaign_id: str(r.campaign_id),
        registered_at: istTimestamp(r.registered_at), origin: "source",
      }));
      await chunked(regRows, 1500, (part) => tx`
        insert into registrations ${tx(part, "registration_id", "person_id", "campaign_id", "registered_at", "origin")}
        on conflict (registration_id) do update set person_id = excluded.person_id, campaign_id = excluded.campaign_id,
          registered_at = excluded.registered_at
        where registrations.origin = 'source'`);
      counts.registrations.upserted = regRows.length;

      const histRows = historyOk.map((r) => ({
        history_id: str(r.history_id), registration_id: str(r.registration_id), person_id: str(r.person_id),
        campaign_id: str(r.campaign_id), effective_at: istTimestamp(r.effective_at), status: str(r.status), origin: "source",
      }));
      await chunked(histRows, 1500, (part) => tx`
        insert into registration_history ${tx(part, "history_id", "registration_id", "person_id", "campaign_id", "effective_at", "status", "origin")}
        on conflict (history_id) do update set registration_id = excluded.registration_id, person_id = excluded.person_id,
          campaign_id = excluded.campaign_id, effective_at = excluded.effective_at, status = excluded.status
        where registration_history.origin = 'source'`);
      counts.history.upserted = histRows.length;

      const chkRows = checkinsOk.map((r) => ({
        event_id: str(r.event_id), person_id: str(r.person_id), registration_id: str(r.registration_id),
        campaign_id: str(r.campaign_id), occurred_at: istTimestamp(r.occurred_at), result: str(r.result),
        verification: str(r.verification), source: str(r.source), origin: "source",
      }));
      await chunked(chkRows, 1500, (part) => tx`
        insert into checkins ${tx(part, "event_id", "person_id", "registration_id", "campaign_id", "occurred_at", "result", "verification", "source", "origin")}
        on conflict (event_id) do update set person_id = excluded.person_id, registration_id = excluded.registration_id,
          campaign_id = excluded.campaign_id, occurred_at = excluded.occurred_at, result = excluded.result,
          verification = excluded.verification, source = excluded.source
        where checkins.origin = 'source'`);
      counts.checkins.upserted = chkRows.length;
    });

    // ------------------------------------------------ validations against the brief's known target history
    const tvs = await sql<{ identified: number; registrations: number; visitors: number; budget: number; target_version: string }[]>`
      select identified_external_people_goal::int as identified, registration_goal::int as registrations,
             unique_external_visitors_goal::int as visitors, marketing_budget_inr::float8 as budget, target_version
      from target_versions where origin = 'source' order by effective_at`;
    EXPECTED_TARGETS.forEach((e, i) => {
      const a = tvs[i];
      const actual = a ? `${a.identified} / ${a.registrations} / ${a.visitors} / ₹${a.budget}` : "missing";
      validations.push({
        check: `Target version ${i + 1} (${e.version} plan): people / registrations / visitors / budget`,
        expected: `${e.identified} / ${e.registrations} / ${e.visitors} / ₹${e.budget}`,
        actual,
        ok: !!a && a.identified === e.identified && a.registrations === e.registrations && a.visitors === e.visitors && a.budget === e.budget,
      });
    });
    const [rc] = await sql<{ people: number; regs: number; hist: number; chk: number; daily: number }[]>`
      select (select count(*) from people where origin='source')::int as people,
             (select count(*) from registrations where origin='source')::int as regs,
             (select count(*) from registration_history where origin='source')::int as hist,
             (select count(*) from checkins where origin='source')::int as chk,
             (select count(*) from marketing_daily where origin='source')::int as daily`;
    const rcCheck = (label: string, expected: number, actual: number) => validations.push({ check: `${label} rows in database = unique workbook IDs`, expected: String(expected), actual: String(actual), ok: expected === actual });
    rcCheck("People", d.people.unique.length, rc.people);
    rcCheck("Registrations", d.registrations.unique.length, rc.regs);
    rcCheck("Registration history", d.history.unique.length, rc.hist);
    rcCheck("Check-ins", d.checkins.unique.length, rc.chk);
    rcCheck("Daily marketing", d.daily.unique.length, rc.daily);

    const failed = validations.filter((v) => !v.ok).length;
    const status: ImportResult["status"] = errors.length || failed ? "succeeded_with_warnings" : "succeeded";
    await sql`update import_runs set finished_at = now(), status = ${status}, counts = ${sql.json(counts)},
              duplicates = ${sql.json(duplicates)}, validations = ${sql.json(validations)}, errors = ${sql.json(errors.slice(0, 200))}
              where id = ${run.id}`;
    await sql`insert into activity_log (actor, entity, entity_id, action, summary)
              values (${opts.triggeredBy ?? "cli"}, 'import', ${run.id}, 'import', ${`Attendee Dataset imported (${status.replace(/_/g, " ")})`})`;
    return { runId: run.id, status, counts, duplicates, validations, errors };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    errors.push({ sheet: "*", message });
    await sql`update import_runs set finished_at = now(), status = 'failed', counts = ${sql.json(counts)},
              duplicates = ${sql.json(duplicates)}, errors = ${sql.json(errors.slice(0, 200))} where id = ${run.id}`;
    return { runId: run.id, status: "failed", counts, duplicates, validations, errors };
  }
}
