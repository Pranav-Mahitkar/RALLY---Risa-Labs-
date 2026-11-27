import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { handle, json, parseBody } from "@/lib/server/api";
import { getSql } from "@/lib/db";
import { importAttendeeWorkbook } from "@/lib/import/attendee";
import { seedDefaults } from "@/lib/seed";

export const maxDuration = 60;

/**
 * Development reset: wipes ALL data (including tasks, experiments, AI history),
 * re-imports the original workbook and re-seeds defaults. Disabled unless
 * ALLOW_DB_RESET=true, and requires the typed confirmation phrase.
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (process.env.ALLOW_DB_RESET !== "true") return json({ error: "Reset is disabled. Set ALLOW_DB_RESET=true on the server to enable it." }, 403);
    await parseBody(req, z.object({ confirm: z.literal("RESET RALLY") }));
    const sql = getSql();
    await sql`truncate activity_log, ai_pending_actions, ai_messages, ai_conversations, tasks, experiments, scenario,
              checkins, registration_history, registrations, interactions, people, marketing_daily, campaigns,
              target_versions, team_members, events, import_runs restart identity cascade`;
    const res = await importAttendeeWorkbook(sql, await readFile(path.join(process.cwd(), "data", "source", "Attendee Dataset.xlsx")), { fileName: "Attendee Dataset.xlsx", triggeredBy: "app" });
    await seedDefaults(sql);
    return json({ ok: true, import: res.status });
  });
}
