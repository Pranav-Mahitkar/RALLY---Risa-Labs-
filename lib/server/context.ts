import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { getSql, isDbConfigured } from "../db";
import { getEventMeta, resolveAsOf, todayIST, type EventMeta } from "../analytics/snapshot";

export const SNAPSHOT_COOKIE = "rally_asof";

export type AppContext =
  | { ok: true; asOf: string; meta: EventMeta; workspace: string; presenter: string; city: string; today: string }
  | { ok: false; reason: "no_database" | "not_migrated" | "not_imported" | "error"; detail?: string };

/** Per-request app context: database readiness, event metadata and the global snapshot date. */
export const getAppContext = cache(async (): Promise<AppContext> => {
  if (!isDbConfigured()) return { ok: false, reason: "no_database" };
  try {
    const sql = getSql();
    const [t] = await sql<{ ok: boolean }[]>`select to_regclass('public.events') is not null as ok`;
    if (!t.ok) return { ok: false, reason: "not_migrated" };
    const meta = await getEventMeta();
    if (!meta) return { ok: false, reason: "not_imported" };
    const jar = await cookies();
    const asOf = resolveAsOf(jar.get(SNAPSHOT_COOKIE)?.value, meta);
    const [s] = await sql<{ workspace_name: string; presenter_name: string; city: string }[]>`select workspace_name, presenter_name, city from scenario where id = 1`;
    return { ok: true, asOf, meta, workspace: s?.workspace_name ?? "CampusFest Growth", presenter: s?.presenter_name ?? "", city: s?.city ?? "Bengaluru", today: todayIST() };
  } catch (e) {
    return { ok: false, reason: "error", detail: e instanceof Error ? e.message : String(e) };
  }
});

/** Snapshot for API routes: explicit ?asOf= wins, then the cookie, then dataset end. */
export async function asOfFromRequest(req: Request): Promise<string> {
  const meta = await getEventMeta();
  const q = new URL(req.url).searchParams.get("asOf");
  if (q) return resolveAsOf(q, meta);
  const jar = await cookies();
  return resolveAsOf(jar.get(SNAPSHOT_COOKIE)?.value, meta);
}
