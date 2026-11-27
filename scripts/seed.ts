import "./_env";
import { getSql } from "../lib/db";
import { seedDefaults } from "../lib/seed";
async function main() { const sql = getSql(); await seedDefaults(sql); console.log("seeded experiments, scenario, starter tasks"); await sql.end(); }
main().catch((e) => { console.error(e); process.exit(1); });
