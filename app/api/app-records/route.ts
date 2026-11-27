import { z } from "zod";
import { handle, json, parseBody } from "@/lib/server/api";
import { deleteAppRecord, listAppPeopleRecords } from "@/lib/repo";
export async function GET() { return handle(async () => json(await listAppPeopleRecords())); }
export async function DELETE(req: Request) {
  return handle(async () => { const b = await parseBody(req, z.object({ kind: z.enum(["registration", "checkin", "status"]), id: z.string().min(1) })); await deleteAppRecord(b.kind, b.id); return json({ ok: true }); });
}
