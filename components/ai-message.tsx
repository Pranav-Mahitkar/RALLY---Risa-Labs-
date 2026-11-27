"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, ChevronRight, CircleAlert, Database, ListChecks, Loader2, X } from "lucide-react";
import type { AnalystMessage, Evidence } from "@/lib/ai/analyst";
import type { PendingAction } from "@/lib/ai/actions";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/lib/cn";

export function Markdown({ children }: { children: string }) {
  return <div className="md text-[13.5px] leading-relaxed"><ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown></div>;
}

export function EvidencePanel({ evidence, asOf, model }: { evidence: Evidence[]; asOf: string | null; model?: string | null }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!evidence.length) return null;
  return (
    <div className="mt-3 rounded-sm border border-rule bg-canvas/60">
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-2.5 py-1.5">
        <Database className="h-3.5 w-3.5 text-ink-3" />
        <span className="text-[11.5px] font-medium text-ink-2">Data used</span>
        <span className="meta">{evidence.length} backend call{evidence.length > 1 ? "s" : ""}{asOf ? ` · snapshot ${asOf}` : ""}{model ? ` · ${model}` : ""}</span>
      </div>
      <ul>
        {evidence.map((e, i) => (
          <li key={i} className="border-b border-rule last:border-0">
            <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-sunk/60">
              <ChevronRight className={cn("h-3 w-3 shrink-0 text-ink-3 transition-transform", open === i && "rotate-90")} />
              <code className="mono flex-1 truncate text-[11.5px]">{e.label}</code>
              {e.ok ? <span className="meta">{e.ms}ms</span> : <Badge tone="coral">error</Badge>}
            </button>
            {open === i && (
              <pre className="mono mx-2.5 mb-2 max-h-64 overflow-auto rounded-xs bg-ink p-2 text-[10.5px] leading-snug text-paper/90">{e.error ? `Error: ${e.error}\n\n` : ""}{JSON.stringify(e.preview, null, 2)}</pre>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ActionCard({ action, onResolved }: { action: PendingAction; onResolved?: (a: PendingAction, message?: string) => void }) {
  const [busy, setBusy] = useState<"confirm" | "cancel" | null>(null);
  const [state, setState] = useState(action);
  const [err, setErr] = useState<string | null>(null);
  const p = state.payload as Record<string, unknown> & { _display?: Record<string, string | null> };
  const decide = async (decision: "confirm" | "cancel") => {
    setBusy(decision); setErr(null);
    const res = await fetch(`/api/ai/actions/${state.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision }) });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok && !j.action) { setErr(j.error ?? "Failed"); return; }
    const next = (j.action ?? { ...state, status: decision === "cancel" ? "cancelled" : "executed" }) as PendingAction;
    setState(next);
    onResolved?.(next, j.message);
  };
  const rows: [string, string][] = state.kind === "create_task"
    ? [["Title", String(p.title)], ["Owner", p._display?.owner_name ?? "Unassigned"], ["Priority", String(p.priority)], ["Deadline", String(p.due_date ?? "—")], ["Campaign", p._display?.campaign_name ?? "—"], ["Experiment", p._display?.experiment_title ?? "—"], ...(p.description ? [["Description", String(p.description)] as [string, string]] : [])]
    : state.kind === "update_campaign_budget"
      ? [["Campaign", String(p.campaign_name)], ["Current allocation", p.previous_budget_inr == null ? "not set" : `₹${Number(p.previous_budget_inr).toLocaleString("en-IN")}`], ["New allocation", `₹${Number(p.new_budget_inr).toLocaleString("en-IN")}`], ["Reason", String(p.reason ?? "")]]
      : state.kind === "update_campaign_status"
        ? [["Campaign", String(p.campaign_name)], ["New status", String(p.status)], ["Reason", String(p.reason ?? "")]]
        : [["Experiment", String(p.experiment_title)], ["Status", `${p.previous_status} → ${p.status}`], ["Reason", String(p.reason ?? "")]];
  const result = state.result as { verified?: boolean; message?: string; record?: { id?: string } } | null;
  return (
    <div className={cn("mt-3 overflow-hidden rounded-sm border", state.status === "proposed" ? "border-ink" : state.status === "executed" ? "border-lime-deep" : "border-rule-2")}>
      <div className={cn("flex items-center gap-2 px-3 py-1.5 text-[12px] font-medium", state.status === "proposed" ? "bg-ink text-paper" : state.status === "executed" ? "bg-lime text-ink" : "bg-sunk text-ink-2")}>
        <ListChecks className="h-3.5 w-3.5" />
        {state.kind === "create_task" ? "Task preview" : "Proposed change"}
        <span className="mono ml-auto text-[10.5px] opacity-80">{{ proposed: "awaiting your confirmation", executed: "saved · verified", cancelled: "cancelled", failed: "failed" }[state.status]}</span>
      </div>
      <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1 bg-paper px-3 py-2.5 text-[12.5px]">
        {rows.map(([k, v]) => <Fragment key={k}><dt className="text-ink-3">{k}</dt><dd className="whitespace-pre-wrap break-words">{v}</dd></Fragment>)}
      </dl>
      {state.status === "proposed" && (
        <div className="flex items-center gap-2 border-t border-rule bg-paper px-3 py-2">
          <Button size="sm" variant="primary" onClick={() => decide("confirm")} loading={busy === "confirm"} disabled={!!busy}><Check className="h-3.5 w-3.5" /> Confirm</Button>
          <Button size="sm" variant="ghost" onClick={() => decide("cancel")} loading={busy === "cancel"} disabled={!!busy}><X className="h-3.5 w-3.5" /> Cancel</Button>
          <span className="meta ml-auto">Nothing changes until you confirm</span>
        </div>
      )}
      {state.status === "executed" && (
        <div className="flex items-center gap-2 border-t border-rule bg-paper px-3 py-2 text-[12px]">
          <Check className="h-3.5 w-3.5 text-good" /> {result?.message ?? "Saved and verified."}
          {state.kind === "create_task" && <Link href="/tasks" className="link ml-auto">Open Tasks</Link>}
        </div>
      )}
      {state.status === "failed" && <div className="border-t border-rule bg-coral-wash px-3 py-2 text-[12px] text-coral-ink">{result?.message ?? (state.result as { error?: string })?.error ?? "The change failed."}</div>}
      {err && <div className="border-t border-rule bg-coral-wash px-3 py-2 text-[12px] text-coral-ink">{err}</div>}
    </div>
  );
}

export function AssistantMessage({ m, onActionResolved }: { m: AnalystMessage; onActionResolved?: (a: PendingAction, message?: string) => void }) {
  if (m.error) {
    return (
      <div className="flex gap-2 rounded-sm border border-coral/40 bg-coral-wash px-3 py-2.5 text-[13px] text-coral-ink">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <div><div className="font-semibold">The analyst could not answer</div><div>{m.error}</div>{m.evidence.length > 0 && <EvidencePanel evidence={m.evidence} asOf={m.as_of} />}</div>
      </div>
    );
  }
  return (
    <div>
      {m.content && <Markdown>{m.content}</Markdown>}
      {m.actions.map((a) => <ActionCard key={a.id} action={a} onResolved={onActionResolved} />)}
      <EvidencePanel evidence={m.evidence} asOf={m.as_of} model={m.model} />
    </div>
  );
}

export function Thinking({ label = "Querying RALLY's data" }: { label?: string }) {
  return <div className="flex items-center gap-2 text-[12.5px] text-ink-3"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {label}…</div>;
}
