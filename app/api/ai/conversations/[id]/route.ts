import { handle, json } from "@/lib/server/api";
import { getSql } from "@/lib/db";
import { loadConversation } from "@/lib/ai/analyst";
type P = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: P) { return handle(async () => json(await loadConversation((await params).id))); }
export async function DELETE(_: Request, { params }: P) { return handle(async () => { await getSql()`delete from ai_conversations where id = ${(await params).id}::uuid`; return json({ ok: true }); }); }
