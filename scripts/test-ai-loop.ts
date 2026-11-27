import "./_env";
import type { Content } from "@google/genai";
import { getSql } from "../lib/db";
import { runAnalystTurn, type GenerateFn } from "../lib/ai/analyst";

/**
 * Tests the analyst ORCHESTRATION (tool execution, evidence capture, history,
 * proposal → confirmation → verified write) with a scripted stand-in for the
 * model. This harness lives only in scripts/ — the app always calls Gemini.
 */
let failures = 0;
const check = (label: string, ok: boolean, detail = "") => { if (!ok) failures++; console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`); };

function scripted(plan: ((contents: Content[]) => ReturnType<GenerateFn>)[]): GenerateFn {
  let i = 0;
  return async ({ contents }) => plan[Math.min(i++, plan.length - 1)](contents);
}
const lastFnResponse = (contents: Content[]) => {
  const parts = contents[contents.length - 1].parts ?? [];
  return parts[0]?.functionResponse?.response as { output?: Record<string, unknown> } | undefined;
};

async function main() {
  const sql = getSql();
  const asOf = "2025-04-20";

  // Turn 1 — investigate
  const t1 = await runAnalystTurn({
    message: "Which campaign is wasting the most marketing budget relative to registrations?", asOf,
    generate: scripted([
      async () => ({ functionCalls: [{ id: "1", name: "compare_campaigns", args: { sort_by: "cost_per_registration", direction: "desc" } }] }),
      async (contents) => {
        const out = lastFnResponse(contents)?.output as { campaigns: { campaign_name: string; cost_per_registration_inr: number }[] };
        return { text: `**Answer** ${out.campaigns[0].campaign_name} at ₹${out.campaigns[0].cost_per_registration_inr} per registration.` };
      },
    ]),
  });
  check("tool executed and evidence recorded", t1.message.evidence.length === 1 && t1.message.evidence[0].ok);
  check("answer grounded in tool output", /Creator Partners at ₹168\.57/.test(t1.message.content), t1.message.content);
  const cid = t1.conversationId;

  // Turn 2 — follow-up uses history; propose a task
  let sawHistory = false;
  const t2 = await runAnalystTurn({
    conversationId: cid, message: "Create a task for the campaign owner to restructure it.", asOf,
    generate: scripted([
      async (contents) => { sawHistory = contents.some((c) => c.role === "model" && JSON.stringify(c.parts).includes("Creator Partners")); return { functionCalls: [{ id: "2", name: "propose_task", args: { title: "Restructure Creator Partners to performance-based pay", campaign: "Creator Partners", priority: "high", due_date: "2099-01-15" } }] }; },
      async () => ({ text: "Task drafted — please confirm." }),
    ]),
  });
  check("follow-up receives prior turns", sawHistory);
  check("proposal created, not executed", t2.message.actions.length === 1 && t2.message.actions[0].status === "proposed");
  const preview = t2.message.actions[0].payload as { owner_id: string; campaign_id: string };
  check("owner resolved from campaign owner", preview.owner_id === "T05" && preview.campaign_id === "C03", JSON.stringify(preview));
  const [{ n: before }] = await sql<{ n: number }[]>`select count(*)::int as n from tasks where title = 'Restructure Creator Partners to performance-based pay'`;
  check("no task written before confirmation", before === 0);

  // Turn 3 — confirm (deterministic server-side execution, no model call)
  const t3 = await runAnalystTurn({ conversationId: cid, message: "Confirm", asOf, generate: async () => { throw new Error("model must not be called on confirm"); } });
  const [task] = await sql`select id, created_by, owner_id, campaign_id from tasks where title = 'Restructure Creator Partners to performance-based pay'`;
  check("task persisted after confirm", !!task && task.created_by === "ai" && task.owner_id === "T05");
  check("assistant reports verified success", /verified/i.test(t3.message.content) && t3.message.actions[0].status === "executed");
  const t4 = await runAnalystTurn({ conversationId: cid, message: "confirm", asOf, generate: scripted([async () => ({ text: "Nothing pending." })]) });
  const [{ n: after }] = await sql<{ n: number }[]>`select count(*)::int as n from tasks where title = 'Restructure Creator Partners to performance-based pay'`;
  check("second confirm does not duplicate", after === 1 && t4.message.content === "Nothing pending.");

  // Tool error is surfaced, not hidden
  const t5 = await runAnalystTurn({ message: "Tell me about the Moon campaign", asOf, generate: scripted([
    async () => ({ functionCalls: [{ id: "5", name: "get_campaign_performance", args: { campaign: "Moon Launch" } }] }),
    async (contents) => ({ text: JSON.stringify(contents[contents.length - 1].parts?.[0]?.functionResponse?.response) }),
  ]) });
  check("unknown campaign returns tool error to model", /No campaign matches/.test(t5.message.content) && t5.message.evidence[0].ok === false);

  // cleanup
  await sql`delete from tasks where title = 'Restructure Creator Partners to performance-based pay'`;
  await sql`delete from ai_conversations where id = any(${[cid, t5.conversationId]}::uuid[])`;
  await sql.end();
  console.log(failures ? `\n${failures} FAILED` : "\nAll AI orchestration checks passed");
  process.exit(failures ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
