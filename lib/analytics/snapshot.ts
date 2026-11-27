import { z } from "zod";
import { getSql } from "../db";

/**
 * Historical snapshot rules
 * - A selected date means the END of that day in Asia/Kolkata.
 * - Timestamped records count when `ts < (date + 1 day) 00:00 +05:30`.
 * - Daily aggregates (marketing) count when `activity_date <= date`.
 */
export const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export type Snapshot = { asOf: string; cutoff: string; label: string };

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}
export function todayIST(): string {
  return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
}

export function makeSnapshot(asOf: string): Snapshot {
  const ok = DateStr.safeParse(asOf);
  if (!ok.success || Number.isNaN(Date.parse(asOf))) throw new Error(`Invalid snapshot date "${asOf}"`);
  return { asOf, cutoff: `${addDays(asOf, 1)}T00:00:00+05:30`, label: `End of ${asOf} IST` };
}

export type EventMeta = {
  event_id: string;
  event_name: string;
  history_start: string;
  history_end: string;
  event_start_date: string;
  event_end_date: string;
  event_starts_at: string;
  event_ends_at: string;
  timezone: string;
  currency: string;
  fictional: boolean;
  campaign_end_date: string;
};

export async function getEventMeta(): Promise<EventMeta | null> {
  const sql = getSql();
  const rows = await sql<EventMeta[]>`
    select e.event_id, e.event_name, e.history_start::text, e.history_end::text,
      to_char(e.event_starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as event_start_date,
      to_char(e.event_ends_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as event_end_date,
      to_char(e.event_starts_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI') as event_starts_at,
      to_char(e.event_ends_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI') as event_ends_at,
      e.timezone, e.currency, e.fictional,
      coalesce((select to_char(max(planned_end_at) at time zone 'Asia/Kolkata', 'YYYY-MM-DD') from campaigns where origin = 'source'),
               to_char(e.event_ends_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD')) as campaign_end_date
    from events e order by e.imported_at desc limit 1`;
  return rows[0] ?? null;
}

/** Clamp a requested date into the selectable range; default = dataset end. */
export function resolveAsOf(requested: string | undefined | null, meta: EventMeta | null): string {
  const fallback = meta?.history_end ?? todayIST();
  if (!requested || !DateStr.safeParse(requested).success) return fallback;
  if (meta && requested < meta.history_start) return meta.history_start;
  const max = todayIST();
  return requested > max ? max : requested;
}
