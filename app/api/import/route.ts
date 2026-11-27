import { readFile } from "node:fs/promises";
import path from "node:path";
import { handle, json } from "@/lib/server/api";
import { getSql } from "@/lib/db";
import { importAttendeeWorkbook } from "@/lib/import/attendee";

export const maxDuration = 60;

/**
 * Re-import the Attendee Dataset. Default: the original bundled workbook.
 * Optionally a multipart upload field "file" (.xlsx with the same sheets).
 * Upserts source rows only; app-created rows and edited source rows are kept.
 */
export async function POST(req: Request) {
  return handle(async () => {
    let buf: Buffer; let name = "Attendee Dataset.xlsx";
    const ct = req.headers.get("content-type") ?? "";
    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const f = form.get("file");
      if (!(f instanceof File)) return json({ error: "Upload a .xlsx file in the 'file' field" }, 400);
      if (f.size > 15 * 1024 * 1024) return json({ error: "File too large (15 MB max)" }, 400);
      buf = Buffer.from(await f.arrayBuffer()); name = f.name;
    } else {
      buf = await readFile(path.join(process.cwd(), "data", "source", "Attendee Dataset.xlsx"));
    }
    const res = await importAttendeeWorkbook(getSql(), buf, { fileName: name, triggeredBy: "app" });
    return json(res, res.status === "failed" ? 422 : 200);
  });
}
