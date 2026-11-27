import { handle, json, parseBody } from "@/lib/server/api";
import { deleteMarketing, updateMarketing } from "@/lib/repo";
import { MarketingPatch } from "@/lib/schemas";

type P = { params: Promise<{ id: string }> };
export async function PATCH(req: Request, { params }: P) { return handle(async () => { await updateMarketing((await params).id, await parseBody(req, MarketingPatch)); return json({ ok: true }); }); }
export async function DELETE(_: Request, { params }: P) { return handle(async () => { try { await deleteMarketing((await params).id); return json({ ok: true }); } catch (e) { return json({ error: (e as Error).message }, (e as Error).name === "NotFoundError" ? 404 : 400); } }); }
