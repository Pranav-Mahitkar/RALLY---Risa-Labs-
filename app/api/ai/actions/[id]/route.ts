import { z } from "zod";
import { handle, json, parseBody } from "@/lib/server/api";
import { getSql } from "@/lib/db";
import { cancelAction, executeAction } from "@/lib/ai/actions";

type P = { params: Promise<{ id: string }> };
const Body = z.object({ decision: z.enum(["confirm", "cancel"]) });

/** Confirm or cancel an AI-proposed action. Executes the payload stored server-side and verifies it persisted. */
export async function POST(req: Request, { params }: P) {
  return handle(async () => {
    const { id } = await params;
    const { decision } = await parseBody(req, Body);
    const sql = getSql();
    if (decision === "cancel") {
      const a = await cancelAction(id);
      if (a?.conversation_id) await sql`insert into ai_messages (conversation_id, role, content, tool_calls) values (${a.conversation_id}::uuid, 'assistant', ${`Cancelled: ${a.summary}. Nothing was changed.`}, ${sql.json({ calls: [], actions: [id] })})`;
      return json({ ok: true, action: a });
    }
    const res = await executeAction(id);
    if (res.action.conversation_id) {
      const content = res.ok ? `**Done — ${res.message}** The change was written through the server API and re-read from the database to verify it.` : `**The change was not completed.** ${res.message}`;
      await sql`insert into ai_messages (conversation_id, role, content, tool_calls) values (${res.action.conversation_id}::uuid, 'assistant', ${content}, ${sql.json({ calls: [], actions: [id] })})`;
    }
    return json(res, res.ok ? 200 : 409);
  });
}
