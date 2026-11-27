import { handle, json } from "@/lib/server/api";
import { revertMarketing } from "@/lib/repo";
type P = { params: Promise<{ id: string }> };
export async function POST(_: Request, { params }: P) { return handle(async () => { await revertMarketing((await params).id); return json({ ok: true }); }); }
