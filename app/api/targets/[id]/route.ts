import { handle, json, parseBody } from "@/lib/server/api";
import { deleteTarget, updateTarget } from "@/lib/repo";
import { TargetPatch } from "@/lib/schemas";
type P = { params: Promise<{ id: string }> };
export async function PATCH(req: Request, { params }: P) { return handle(async () => { await updateTarget((await params).id, await parseBody(req, TargetPatch)); return json({ ok: true }); }); }
export async function DELETE(_: Request, { params }: P) { return handle(async () => { try { await deleteTarget((await params).id); return json({ ok: true }); } catch (e) { return json({ error: (e as Error).message }, 400); } }); }
