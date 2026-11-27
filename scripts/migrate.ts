import "./_env";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { getSql } from "../lib/db";

async function main() {
  const sql = getSql();
  const dir = path.join(process.cwd(), "supabase", "migrations");
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    process.stdout.write(`applying ${f} … `);
    await sql.unsafe(readFileSync(path.join(dir, f), "utf8"));
    console.log("ok");
  }
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
