import "./_env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { getSql } from "../lib/db";
import { importAttendeeWorkbook } from "../lib/import/attendee";

async function main() {
  const file = process.argv[2] ?? path.join(process.cwd(), "data", "source", "Attendee Dataset.xlsx");
  const sql = getSql();
  const t = Date.now();
  const res = await importAttendeeWorkbook(sql, readFileSync(file), { fileName: path.basename(file), triggeredBy: "cli" });
  console.log(`import ${res.status} in ${((Date.now() - t) / 1000).toFixed(1)}s (run ${res.runId})`);
  console.table(Object.fromEntries(Object.entries(res.counts)));
  console.table(Object.fromEntries(Object.entries(res.duplicates).map(([k, v]) => [k, { identical: v.identical, conflicting: v.conflicting, ids: v.ids.join(" ") }])));
  for (const v of res.validations) console.log(`${v.ok ? "PASS" : "FAIL"}  ${v.check}: expected ${v.expected}, got ${v.actual}`);
  if (res.errors.length) console.log("issues:", res.errors.slice(0, 20));
  await sql.end();
  if (res.status === "failed") process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
