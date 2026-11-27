import { getSql } from "../db";
import { createTask, getTask, patchCampaign, getCampaignRow, updateExperiment } from "../repo";
import { TaskInput } from "../schemas";

/**
 * AI-proposed actions. The model can only PROPOSE (stored as a row in
 * ai_pending_actions). Execution happens when the user confirms — via the
 * Confirm button or by replying "confirm" — and runs the payload stored on the
 * server, then re-reads the database to verify the change persisted.
 */

export type PendingAction = {
  id: string;
  conversation_id: string | null;
  kind: "create_task" | "update_campaign_budget" | "update_experiment_status" | "update_campaign_status";
  payload: Record<string, unknown>;
  summary: string;
  status: "proposed" | "executed" | "cancelled" | "failed";
  result: Record<string, unknown> | null;
  created_at: string;
};

export async function createPendingAction(conversationId: string | null, kind: PendingAction["kind"], payload: Record<string, unknown>, summary: string) {
  const sql = getSql();
  const [r] = await sql<PendingAction[]>`
    insert into ai_pending_actions (conversation_id, kind, payload, summary)
    values (${conversationId}, ${kind}, ${sql.json(payload as never)}, ${summary})
    returning id, conversation_id, kind, payload, summary, status, result, created_at::text`;
  return r;
}

export async function getPendingActions(ids: string[]) {
  if (!ids.length) return [];
  const sql = getSql();
  return sql<PendingAction[]>`select id, conversation_id, kind, payload, summary, status, result, created_at::text from ai_pending_actions where id = any(${ids}::uuid[])`;
}
export async function openActionsForConversation(conversationId: string) {
  const sql = getSql();
  return sql<PendingAction[]>`select id, conversation_id, kind, payload, summary, status, result, created_at::text from ai_pending_actions
    where conversation_id = ${conversationId}::uuid and status = 'proposed' order by created_at desc`;
}

export async function cancelAction(id: string) {
  const sql = getSql();
  const rows = await sql<PendingAction[]>`update ai_pending_actions set status = 'cancelled', resolved_at = now() where id = ${id}::uuid and status = 'proposed'
    returning id, conversation_id, kind, payload, summary, status, result, created_at::text`;
  return rows[0] ?? null;
}

export type ExecutionResult = { ok: boolean; verified: boolean; message: string; action: PendingAction; record?: unknown };

export async function executeAction(id: string): Promise<ExecutionResult> {
  const sql = getSql();
  // Claim the action atomically so a double-click cannot execute it twice.
  const claimed = await sql<PendingAction[]>`
    update ai_pending_actions set status = 'executed', resolved_at = now()
    where id = ${id}::uuid and status = 'proposed'
    returning id, conversation_id, kind, payload, summary, status, result, created_at::text`;
  const action = claimed[0];
  if (!action) {
    const [cur] = await sql<PendingAction[]>`select id, conversation_id, kind, payload, summary, status, result, created_at::text from ai_pending_actions where id = ${id}::uuid`;
    if (!cur) throw new Error("Action not found");
    return { ok: cur.status === "executed", verified: Boolean(cur.result?.verified), message: `This action is already ${cur.status}.`, action: cur };
  }
  try {
    let record: unknown = null;
    let verified = false;
    let message = "";
    const p = action.payload;
    if (action.kind === "create_task") {
      const input = TaskInput.parse(p);
      const created = await createTask(input, "ai", `ai_action:${action.id}`);
      const check = created ? await getTask(created.id) : null;
      verified = !!check && check.title === input.title;
      record = check;
      message = verified ? `Task “${check!.title}” saved and verified in the database.` : "Task insert did not verify.";
    } else if (action.kind === "update_campaign_budget") {
      const after = await patchCampaign(String(p.campaign_id), { budget_inr: p.new_budget_inr == null ? null : Number(p.new_budget_inr) }, "ai");
      const check = await getCampaignRow(String(p.campaign_id));
      verified = !!check && (check.budget_inr ?? null) === (p.new_budget_inr == null ? null : Number(p.new_budget_inr));
      record = check ?? after;
      message = verified ? `Budget allocation for ${check!.campaign_name} is now ₹${Number(check!.budget_inr).toLocaleString("en-IN")} (verified).` : "Budget update did not verify.";
    } else if (action.kind === "update_campaign_status") {
      await patchCampaign(String(p.campaign_id), { status: p.status as "active" }, "ai");
      const check = await getCampaignRow(String(p.campaign_id));
      verified = !!check && check.status === p.status;
      record = check;
      message = verified ? `${check!.campaign_name} status is now ${check!.status} (verified).` : "Status update did not verify.";
    } else if (action.kind === "update_experiment_status") {
      await updateExperiment(String(p.experiment_id), { status: p.status as "approved" }, "ai");
      const [check] = await sql`select id, title, status from experiments where id = ${String(p.experiment_id)}::uuid`;
      verified = !!check && check.status === p.status;
      record = check;
      message = verified ? `Experiment “${check!.title}” status is now ${check!.status} (verified).` : "Experiment update did not verify.";
    }
    const result = { verified, message, record: record as never };
    await sql`update ai_pending_actions set status = ${verified ? "executed" : "failed"}, result = ${sql.json(result)} where id = ${id}::uuid`;
    return { ok: verified, verified, message, action: { ...action, status: verified ? "executed" : "failed", result }, record };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await sql`update ai_pending_actions set status = 'failed', result = ${sql.json({ verified: false, error: msg })} where id = ${id}::uuid`;
    return { ok: false, verified: false, message: `The change failed: ${msg}`, action: { ...action, status: "failed" } };
  }
}
