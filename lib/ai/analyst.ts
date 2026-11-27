import { GoogleGenAI, type Content, type FunctionCall, type GenerateContentConfig, type Part } from "@google/genai";
import { getSql } from "../db";
import { getEventMeta, todayIST } from "../analytics/snapshot";
import { TOOL_MAP, describeToolCall, toolDeclarations, type ToolContext } from "./tools";
import { cancelAction, executeAction, getPendingActions, openActionsForConversation, type PendingAction } from "./actions";
import { NOT_IN_DATASET } from "../analytics/quality";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
export const geminiModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
export const isGeminiConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim());

export class AiNotConfiguredError extends Error {
  constructor() { super("GEMINI_API_KEY is not set on the server. Add it to .env.local (or your Vercel project settings) and restart. The AI analyst does not fall back to canned answers."); this.name = "AiNotConfiguredError"; }
}

export type Evidence = { name: string; label: string; args: Record<string, unknown>; ok: boolean; ms: number; error?: string; preview?: unknown };
export type AnalystMessage = { id: string; role: "user" | "assistant"; content: string; evidence: Evidence[]; actions: PendingAction[]; as_of: string | null; model: string | null; error: string | null; created_at: string };

type GenerateResult = { functionCalls?: FunctionCall[]; text?: string; candidates?: { content?: Content }[] };
export type GenerateFn = (req: { model: string; contents: Content[]; config: GenerateContentConfig }) => Promise<GenerateResult>;

let client: GoogleGenAI | null = null;
function defaultGenerate(): GenerateFn {
  if (!isGeminiConfigured()) throw new AiNotConfiguredError();
  client ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY!, httpOptions: { apiVersion: process.env.GEMINI_API_VERSION ?? "v1beta" } });
  return async (req) => {
    const r = await client!.models.generateContent(req);
    return { functionCalls: r.functionCalls, text: r.text, candidates: r.candidates };
  };
}

async function systemInstruction(asOf: string) {
  const meta = await getEventMeta();
  return `You are RALLY's AI Growth Analyst — an experienced growth analyst embedded in the CampusFest growth team's command center. You work only from the application's live database through the tools provided.

CONTEXT
- Selected historical snapshot: end of ${asOf} (Asia/Kolkata). Tools default to this snapshot. The user may ask about other dates; pass as_of then.
- Today's real date (IST): ${todayIST()}. Task deadlines and experiment windows use real dates.
- Historical dataset: ${meta ? `${meta.event_name}, a FICTIONAL synthetic event held ${meta.event_start_date} to ${meta.event_end_date}; records cover ${meta.history_start} to ${meta.history_end}.` : "not imported."} Treat it as a historical benchmark, never as live current-year data.
- Currency is INR. Format money with Indian grouping, e.g. ₹2,74,000.

HARD RULES
1. Every number you state must come from a tool result in THIS turn (or a calculate() call on such numbers). Never reuse numbers from earlier messages — data may have changed; call the tools again. Never estimate or do mental arithmetic: use calculate().
2. Show numerator and denominator for every rate or cost ratio (e.g. "₹59,000 ÷ 175 attendees = ₹337").
3. Anonymous activity (impressions, clicks, summed reported reach, sessions, registration starts) are event counts, not people, and never registrations. Summed reach is not unique people.
4. Attributed registrations/attendees are recorded source relationships, not proof of incremental causal impact. Say so when comparing campaigns or recommending budget moves. Distinguish observed correlation from proven cause.
5. Verified attendance = distinct external people with an admitted AND verified check-in.
6. Experiment contributions are planning assumptions. Never say an experiment produced results unless get_experiment_performance shows recorded results in its window.
7. If the data cannot answer a question, say so plainly, explain what is missing, and suggest what data would answer it. Call get_data_quality_report to confirm before refusing. Known gaps include: ${NOT_IN_DATASET.join("; ")}.
8. Never invent sources, campaigns, people or metrics. If a campaign/experiment name doesn't resolve, say so.
9. You cannot change data directly. To create a task or change a budget/status, call the matching propose_* tool, then tell the user to confirm (Confirm button, or reply "confirm"). Never claim a change happened. Resolve owners via list_team_members or the campaign's owner. Pick realistic deadlines on or after today.
10. Follow-ups: use the conversation to resolve references like "it", "that campaign" or "the owner", but re-fetch numbers.

RESPONSE FORMAT (markdown, concise, no preamble)
**Answer** — one or two sentences that directly answer the question.
**Supporting numbers** — a compact bullet list or a small markdown table, with numerators/denominators.
**Diagnosis** — what the evidence shows and what it cannot establish (skip for pure lookups).
**Recommended next action** — specific, measurable (KPI, threshold, owner, timeline) where relevant.
**Risks & uncertainty** — assumptions, attribution limits, data gaps.
For simple lookups, use only Answer + Supporting numbers + one line of caveats. Do not add a "data used" section; the app shows the tool calls you made. Keep the whole reply under ~250 words unless the user asks for depth.`;
}

const CONFIRM_RE = /^\s*(confirm(ed)?|yes[,!.]?\s*(confirm|create|do it|go ahead|please)?|go ahead|approve(d)?|do it|ok(ay)?,?\s*(confirm|create it|do it)?)\s*[.!]*\s*$/i;
const CANCEL_RE = /^\s*(cancel|no[,.!]?\s*(cancel|don'?t|stop)?|discard|never ?mind)\s*[.!]*\s*$/i;

async function saveMessage(conversationId: string, role: "user" | "assistant", content: string, extra: { evidence?: Evidence[]; actionIds?: string[]; asOf?: string; model?: string | null; error?: string | null } = {}) {
  const sql = getSql();
  const [r] = await sql<{ id: string; created_at: string }[]>`
    insert into ai_messages (conversation_id, role, content, tool_calls, as_of_date, model, error)
    values (${conversationId}::uuid, ${role}, ${content}, ${sql.json({ calls: extra.evidence ?? [], actions: extra.actionIds ?? [] } as never)},
      ${extra.asOf ?? null}::date, ${extra.model ?? null}, ${extra.error ?? null})
    returning id, created_at::text`;
  await sql`update ai_conversations set updated_at = now(), as_of_date = coalesce(${extra.asOf ?? null}::date, as_of_date) where id = ${conversationId}::uuid`;
  if (extra.actionIds?.length) await sql`update ai_pending_actions set message_id = ${r.id}::uuid where id = any(${extra.actionIds}::uuid[])`;
  return r;
}

export async function ensureConversation(id: string | null | undefined, firstMessage: string, asOf: string) {
  const sql = getSql();
  if (id) {
    const [c] = await sql`select id from ai_conversations where id = ${id}::uuid`;
    if (c) return id;
  }
  const title = firstMessage.replace(/\s+/g, " ").trim().slice(0, 80) || "New analysis";
  const [c] = await sql<{ id: string }[]>`insert into ai_conversations (title, as_of_date) values (${title}, ${asOf}::date) returning id`;
  return c.id;
}

export async function loadConversation(id: string): Promise<AnalystMessage[]> {
  const sql = getSql();
  const rows = await sql<{ id: string; role: "user" | "assistant"; content: string; tool_calls: { calls?: Evidence[]; actions?: string[] } | []; as_of_date: string | null; model: string | null; error: string | null; created_at: string }[]>`
    select id, role, content, tool_calls, as_of_date::text, model, error, created_at::text from ai_messages
    where conversation_id = ${id}::uuid order by created_at, id`;
  const actionIds = rows.flatMap((r) => (Array.isArray(r.tool_calls) ? [] : r.tool_calls.actions ?? []));
  const actions = await getPendingActions(actionIds);
  return rows.map((r) => {
    const tc = Array.isArray(r.tool_calls) ? {} : r.tool_calls;
    return { id: r.id, role: r.role, content: r.content, evidence: tc.calls ?? [], actions: (tc.actions ?? []).map((a) => actions.find((x) => x.id === a)).filter(Boolean) as PendingAction[], as_of: r.as_of_date, model: r.model, error: r.error, created_at: r.created_at };
  });
}

function previewOf(result: unknown): unknown {
  const s = JSON.stringify(result);
  return s.length > 1800 ? JSON.parse(JSON.stringify(result, (_k, v) => (Array.isArray(v) && v.length > 8 ? [...v.slice(0, 8), `… ${v.length - 8} more`] : v))) : result;
}

export async function runAnalystTurn(opts: { conversationId?: string | null; message: string; asOf: string; generate?: GenerateFn; maxRounds?: number }) {
  const message = opts.message.trim().slice(0, 4000);
  if (!message) throw new Error("Message is empty");
  // Fail fast before persisting anything if Gemini isn't configured.
  const generate = opts.generate ?? defaultGenerate();
  const conversationId = await ensureConversation(opts.conversationId, message, opts.asOf);
  const prior = await loadConversation(conversationId);
  await saveMessage(conversationId, "user", message, { asOf: opts.asOf });

  // Deterministic confirmation path: "confirm" executes the single open proposal server-side.
  const open = await openActionsForConversation(conversationId);
  if (open.length && CONFIRM_RE.test(message)) {
    if (open.length > 1) {
      const content = `There are ${open.length} proposals waiting. Use the Confirm button on the one you want, so nothing is executed by mistake:\n\n${open.map((a) => `- ${a.summary}`).join("\n")}`;
      const saved = await saveMessage(conversationId, "assistant", content, { asOf: opts.asOf, actionIds: open.map((a) => a.id) });
      return { conversationId, message: { id: saved.id, role: "assistant" as const, content, evidence: [], actions: open, as_of: opts.asOf, model: null, error: null, created_at: saved.created_at } };
    }
    const res = await executeAction(open[0].id);
    const content = res.ok
      ? `**Done — ${res.message}**\n\nThe change was written through the server API and re-read from the database to verify it.${open[0].kind === "create_task" ? " It now appears on the Tasks page." : " Dashboards and analytics reflect it on the next load."}`
      : `**The change was not completed.** ${res.message}`;
    const saved = await saveMessage(conversationId, "assistant", content, { asOf: opts.asOf, actionIds: [open[0].id], evidence: [{ name: "execute_confirmed_action", label: `execute_confirmed_action(${open[0].kind})`, args: { action_id: open[0].id }, ok: res.ok, ms: 0, preview: res.record }] });
    return { conversationId, message: { id: saved.id, role: "assistant" as const, content, evidence: [], actions: [res.action], as_of: opts.asOf, model: null, error: null, created_at: saved.created_at } };
  }
  if (open.length && CANCEL_RE.test(message)) {
    for (const a of open) await cancelAction(a.id);
    const content = `Cancelled ${open.length === 1 ? "the proposal" : `${open.length} proposals`}. Nothing was changed.`;
    const saved = await saveMessage(conversationId, "assistant", content, { asOf: opts.asOf, actionIds: open.map((a) => a.id) });
    return { conversationId, message: { id: saved.id, role: "assistant" as const, content, evidence: [], actions: await getPendingActions(open.map((a) => a.id)), as_of: opts.asOf, model: null, error: null, created_at: saved.created_at } };
  }

  // Conversation history as plain text turns (numbers in it are NOT reused — rule 1).
  const contents: Content[] = prior.slice(-20).filter((m) => m.content && !m.error).map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.role === "assistant" && m.actions.length ? `${m.content}\n\n[Proposals in this message: ${m.actions.map((a) => `${a.summary} — ${a.status}`).join("; ")}]` : m.content }],
  }));
  contents.push({ role: "user", parts: [{ text: message }] });

  const ctx: ToolContext = { asOf: opts.asOf, conversationId, proposed: [] };
  const evidence: Evidence[] = [];
  const config: GenerateContentConfig = { systemInstruction: await systemInstruction(opts.asOf), tools: [{ functionDeclarations: toolDeclarations() }], temperature: 0.2 };
  const model = geminiModel();
  let finalText = "";
  try {
    for (let round = 0; round < (opts.maxRounds ?? 8); round++) {
      const res = await generate({ model, contents, config });
      const calls = res.functionCalls ?? [];
      if (!calls.length) { finalText = (res.text ?? "").trim(); break; }
      // Keep the model turn verbatim (preserves thought signatures for Gemini 3 function calling).
      const modelContent = res.candidates?.[0]?.content ?? { role: "model", parts: calls.map((c) => ({ functionCall: c })) };
      contents.push({ role: "model", parts: modelContent.parts ?? [] });
      const responses: Part[] = [];
      for (const call of calls) {
        const name = call.name ?? "";
        const args = (call.args ?? {}) as Record<string, unknown>;
        const tool = TOOL_MAP.get(name);
        const t0 = Date.now();
        let result: unknown;
        let ok = true;
        let err: string | undefined;
        if (!tool) { ok = false; err = `Unknown tool ${name}`; result = { error: err }; }
        else {
          try { result = await tool.run(args, ctx); if (result && typeof result === "object" && "error" in (result as object)) { ok = false; err = String((result as { error: unknown }).error); } }
          catch (e) { ok = false; err = e instanceof Error ? e.message : String(e); result = { error: err }; }
        }
        evidence.push({ name, label: describeToolCall(name, args), args, ok, ms: Date.now() - t0, error: err, preview: previewOf(result) });
        responses.push({ functionResponse: { id: call.id, name, response: ok ? { output: result } : { error: result } } });
      }
      contents.push({ role: "user", parts: responses });
      if (round === (opts.maxRounds ?? 8) - 1) finalText = "I ran out of analysis steps before reaching a conclusion. Try narrowing the question (e.g. one campaign or one metric).";
    }
    if (!finalText) finalText = "The model returned an empty response. Please try again.";
  } catch (e) {
    const msg = describeGeminiError(e);
    const saved = await saveMessage(conversationId, "assistant", "", { asOf: opts.asOf, evidence, error: msg, model, actionIds: ctx.proposed.map((a) => a.id) });
    return { conversationId, message: { id: saved.id, role: "assistant" as const, content: "", evidence, actions: ctx.proposed, as_of: opts.asOf, model, error: msg, created_at: saved.created_at } };
  }
  const saved = await saveMessage(conversationId, "assistant", finalText, { asOf: opts.asOf, evidence, model, actionIds: ctx.proposed.map((a) => a.id) });
  return { conversationId, message: { id: saved.id, role: "assistant" as const, content: finalText, evidence, actions: ctx.proposed, as_of: opts.asOf, model, error: null, created_at: saved.created_at } };
}

export function describeGeminiError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/API key not valid|API_KEY_INVALID|permission/i.test(raw)) return "Gemini rejected the API key. Check GEMINI_API_KEY on the server.";
  if (/not found|404|is not supported/i.test(raw) && /model/i.test(raw)) return `The Gemini model "${geminiModel()}" is not available for this key. Set GEMINI_MODEL to a supported Flash model.`;
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(raw)) return "Gemini rate limit or quota reached. Wait a minute and retry.";
  if (/fetch failed|ENOTFOUND|ECONNRESET|ETIMEDOUT|network/i.test(raw)) return "Could not reach the Gemini API from the server (network error).";
  return `Gemini request failed: ${raw.slice(0, 300)}`;
}
