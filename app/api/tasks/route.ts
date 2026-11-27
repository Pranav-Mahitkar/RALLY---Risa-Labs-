import { handle, json, parseBody } from "@/lib/server/api";
import { createTask, listTasks } from "@/lib/repo";
import { TaskInput } from "@/lib/schemas";

export async function GET(req: Request) {
  return handle(async () => {
    const u = new URL(req.url).searchParams;
    return json(await listTasks({ campaignId: u.get("campaign"), experimentId: u.get("experiment"), status: u.get("status"), ownerId: u.get("owner") }));
  });
}
export async function POST(req: Request) {
  return handle(async () => json(await createTask(await parseBody(req, TaskInput)), 201));
}
