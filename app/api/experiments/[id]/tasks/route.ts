import { z } from "zod";
import { handle, json, parseBody } from "@/lib/server/api";
import { createTask } from "@/lib/repo";
import { listExperiments } from "@/lib/analytics/experiments";
import { experimentTaskTemplates } from "@/lib/experiment-tasks";
import { todayIST } from "@/lib/analytics/snapshot";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ keys: z.array(z.string()).min(1, "Pick at least one task"), owner_id: z.string().nullable().optional() });

/** Convert an experiment into tasks using the shared template set. */
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const { id } = await params;
    const body = await parseBody(req, Body);
    const e = (await listExperiments()).find((x) => x.id === id);
    if (!e) return json({ error: "Experiment not found" }, 404);
    const tpl = experimentTaskTemplates(e, todayIST()).filter((t) => body.keys.includes(t.key));
    const created = [];
    for (const t of tpl) created.push(await createTask({ title: t.title.slice(0, 200), description: t.description, status: "todo", priority: t.priority, owner_id: body.owner_id ?? e.owner_id, due_date: t.due_date, campaign_id: e.linked_campaign_id, experiment_id: e.id }));
    return json({ created }, 201);
  });
}
