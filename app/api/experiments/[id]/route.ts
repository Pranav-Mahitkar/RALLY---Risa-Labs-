import { handle, json, parseBody } from "@/lib/server/api";
import { asOfFromRequest } from "@/lib/server/context";
import { deleteExperiment, updateExperiment } from "@/lib/repo";
import { getExperimentPerformance } from "@/lib/analytics/experiments";
import { ExperimentPatch } from "@/lib/schemas";

type P = { params: Promise<{ id: string }> };
export async function GET(req: Request, { params }: P) { return handle(async () => { const r = await getExperimentPerformance((await params).id, await asOfFromRequest(req)); return r ? json(r) : json({ error: "Experiment not found" }, 404); }); }
export async function PATCH(req: Request, { params }: P) { return handle(async () => { await updateExperiment((await params).id, await parseBody(req, ExperimentPatch)); return json({ ok: true }); }); }
export async function DELETE(_: Request, { params }: P) { return handle(async () => { await deleteExperiment((await params).id); return json({ ok: true }); }); }
