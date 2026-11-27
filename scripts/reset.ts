import "./_env";
import { getSql } from "../lib/db";

/** Development reset: drops ALL RALLY data (source + app). Requires --yes. */
async function main() {
  if (!process.argv.includes("--yes")) {
    console.log("This deletes every RALLY table's data, including tasks, experiments and AI history.\nRe-run with: npm run db:reset -- --yes");
    process.exit(1);
  }
  const sql = getSql();
  await sql`truncate activity_log, ai_pending_actions, ai_messages, ai_conversations, tasks, experiments, scenario,
            checkins, registration_history, registrations, interactions, people, marketing_daily, campaigns,
            target_versions, team_members, events, import_runs restart identity cascade`;
  console.log("All RALLY data deleted. Run `npm run db:import && npm run db:seed` to restore.");
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
