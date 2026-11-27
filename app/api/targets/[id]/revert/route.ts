import { handle, json } from "@/lib/server/api";
import { revertTarget } from "@/lib/repo";
type P = { params: Promise<{ id: string }> };
export async function POST(_: Request, { params }: P) { return handle(async () => { await revertTarget((await params).id); return json({ ok: true }); }); }
