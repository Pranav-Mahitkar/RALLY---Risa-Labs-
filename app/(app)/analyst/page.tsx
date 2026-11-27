import { getAppContext } from "@/lib/server/context";
import { getSql } from "@/lib/db";
import { geminiModel, isGeminiConfigured, loadConversation } from "@/lib/ai/analyst";
import { AnalystWorkspace } from "@/components/analyst-workspace";

export const metadata = { title: "AI Growth Analyst" };

export default async function AnalystPage({ searchParams }: { searchParams: Promise<{ c?: string; q?: string }> }) {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const sp = await searchParams;
  const sql = getSql();
  const conversations = await sql<{ id: string; title: string; as_of_date: string | null; updated_at: string; messages: number }[]>`
    select c.id, c.title, c.as_of_date::text, c.updated_at::text, (select count(*) from ai_messages m where m.conversation_id = c.id)::int as messages
    from ai_conversations c order by c.updated_at desc limit 40`;
  const valid = sp.c && /^[0-9a-f-]{36}$/i.test(sp.c) && conversations.some((c) => c.id === sp.c) ? sp.c : null;
  const messages = valid ? await loadConversation(valid) : [];
  return <AnalystWorkspace conversations={[...conversations]} initialId={valid} initialMessages={messages} initialQuestion={sp.q ?? null} ai={{ configured: isGeminiConfigured(), model: geminiModel() }} asOf={ctx.asOf} />;
}
