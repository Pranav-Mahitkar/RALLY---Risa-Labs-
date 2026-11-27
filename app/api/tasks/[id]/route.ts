import { handle, json, parseBody } from "@/lib/server/api";
import { deleteTask, getTask, updateTask } from "@/lib/repo";
import { TaskPatch } from "@/lib/schemas";

type P = { params: Promise<{ id: string }> };
export async function GET(_: Request, { params }: P) { return handle(async () => { const t = await getTask((await params).id); return t ? json(t) : json({ error: "Task not found" }, 404); }); }
export async function PATCH(req: Request, { params }: P) { return handle(async () => json(await updateTask((await params).id, await parseBody(req, TaskPatch)))); }
export async function DELETE(_: Request, { params }: P) { return handle(async () => { await deleteTask((await params).id); return json({ ok: true }); }); }
