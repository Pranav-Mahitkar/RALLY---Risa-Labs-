import { handle, json } from "@/lib/server/api";
import { getSql } from "@/lib/db";
export async function GET() {
  return handle(async () => json(await getSql()`select c.id, c.title, c.as_of_date::text, c.updated_at::text, (select count(*) from ai_messages m where m.conversation_id = c.id)::int as messages from ai_conversations c order by c.updated_at desc limit 50`));
}
