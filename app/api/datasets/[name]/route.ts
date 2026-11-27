import { readFile } from "node:fs/promises";
import path from "node:path";

const FILES: Record<string, string> = { attendee: "Attendee Dataset.xlsx", sponsor: "Sponsor Dataset.xlsx" };
type P = { params: Promise<{ name: string }> };

/** Download the untouched original workbooks. The Sponsor Dataset is kept as a reference asset only. */
export async function GET(_: Request, { params }: P) {
  const file = FILES[(await params).name];
  if (!file) return new Response("Unknown dataset", { status: 404 });
  const buf = await readFile(path.join(process.cwd(), "data", "source", file));
  return new Response(new Uint8Array(buf), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${file}"`, "cache-control": "no-store" } });
}
