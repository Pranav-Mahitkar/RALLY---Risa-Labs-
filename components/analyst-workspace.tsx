"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUp, CircleAlert, History, MessageSquarePlus, Sparkles, Trash2 } from "lucide-react";
import type { AnalystMessage } from "@/lib/ai/analyst";
import type { PendingAction } from "@/lib/ai/actions";
import { AssistantMessage, Thinking } from "@/components/ai-message";
import { Badge, Button, Textarea } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fmtDate } from "@/lib/format";

type Conv = { id: string; title: string; as_of_date: string | null; updated_at: string; messages: number };

const STARTERS = [
  "Are we on track to reach our attendance goal?",
  "Find our most inefficient campaign.",
  "Where are we losing potential attendees?",
  "Compare Campus Ambassadors and Student Referrals.",
  "How should we reallocate ₹15,000 of our budget?",
  "What should the growth team prioritize this week?",
];
const WORKFLOW = [
  "Which campaign is wasting the most marketing budget relative to registrations?",
  "Why do you think this is happening?",
  "How should we improve this?",
  "Create a task for the campaign owner to run that test.",
];

export function AnalystWorkspace({ conversations, initialId, initialMessages, initialQuestion, ai, asOf }: { conversations: Conv[]; initialId: string | null; initialMessages: AnalystMessage[]; initialQuestion: string | null; ai: { configured: boolean; model: string }; asOf: string }) {
  const router = useRouter();
  const [convId, setConvId] = useState<string | null>(initialId);
  const [messages, setMessages] = useState<AnalystMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);
  useEffect(() => { setConvId(initialId); setMessages(initialMessages); }, [initialId, initialMessages]);
  useEffect(() => { if (initialQuestion && !sentInitial.current && ai.configured) { sentInitial.current = true; send(initialQuestion); } }, [initialQuestion]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || busy) return;
    setErr(null); setInput(""); setBusy(true);
    const optimistic: AnalystMessage = { id: `tmp-${Date.now()}`, role: "user", content: msg, evidence: [], actions: [], as_of: asOf, model: null, error: null, created_at: new Date().toISOString() };
    setMessages((m) => [...m, optimistic]);
    try {
      const res = await fetch("/api/ai/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: msg, conversationId: convId }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? "The analyst request failed."); setMessages((m) => m.filter((x) => x.id !== optimistic.id)); setInput(msg); return; }
      setMessages((m) => [...m, j.message]);
      if (!convId) { setConvId(j.conversationId); window.history.replaceState(null, "", `/analyst?c=${j.conversationId}`); }
      router.refresh();
    } catch (e) { setErr((e as Error).message); setMessages((m) => m.filter((x) => x.id !== optimistic.id)); setInput(msg); }
    finally { setBusy(false); }
  };
  const onActionResolved = (a: PendingAction, message?: string) => {
    setMessages((m) => [...m.map((x) => ({ ...x, actions: x.actions.map((y) => (y.id === a.id ? a : y)) })),
      { id: `sys-${a.id}-${a.status}`, role: "assistant", content: a.status === "cancelled" ? `Cancelled: ${a.summary}. Nothing was changed.` : a.status === "executed" ? `**Done — ${message ?? "saved and verified."}**` : `**The change was not completed.** ${message ?? ""}`, evidence: [], actions: [], as_of: asOf, model: null, error: null, created_at: new Date().toISOString() }]);
    router.refresh();
  };
  const newChat = () => { setConvId(null); setMessages([]); setErr(null); window.history.replaceState(null, "", "/analyst"); };
  const delConv = async (id: string) => { if (!confirm("Delete this conversation?")) return; await fetch(`/api/ai/conversations/${id}`, { method: "DELETE" }); if (id === convId) newChat(); router.refresh(); };

  return (
    <div className="grid h-[calc(100vh-7.5rem)] min-h-[560px] gap-4 lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_280px]">
      <aside className="panel hidden min-h-0 flex-col lg:flex">
        <div className="flex items-center justify-between border-b border-rule px-3 py-2.5">
          <span className="flex items-center gap-1.5 text-[12.5px] font-semibold"><History className="h-3.5 w-3.5" /> Conversations</span>
          <Button size="icon" variant="ghost" onClick={newChat} aria-label="New conversation"><MessageSquarePlus className="h-4 w-4" /></Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto py-1">
          {conversations.map((c) => (
            <li key={c.id} className="group relative">
              <a href={`/analyst?c=${c.id}`} className={cn("block px-3 py-2 pr-8 hover:bg-sunk/60", c.id === convId && "bg-sunk")}>
                <div className="truncate text-[12.5px] font-medium">{c.title}</div>
                <div className="meta">{c.messages} msgs · {fmtDate(c.updated_at.slice(0, 10))}</div>
              </a>
              <button onClick={() => delConv(c.id)} className="absolute right-2 top-2.5 hidden text-ink-3 hover:text-coral group-hover:block" aria-label="Delete conversation"><Trash2 className="h-3.5 w-3.5" /></button>
            </li>
          ))}
          {conversations.length === 0 && <li className="px-3 py-3 text-[12px] text-ink-3">No conversations yet.</li>}
        </ul>
      </aside>

      <section className="panel flex min-h-0 flex-col">
        <div className="flex items-center gap-2 border-b border-rule px-4 py-2.5">
          <Sparkles className="h-4 w-4 text-lime-deep" />
          <span className="text-[13.5px] font-semibold">AI Growth Analyst</span>
          <Badge tone="outline" className="ml-1">snapshot {asOf}</Badge>
          <span className="meta ml-auto hidden sm:inline">{ai.configured ? `${ai.model} · server-side · live tools` : "not configured"}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {!ai.configured && (
            <div className="mb-4 flex gap-2 rounded-sm border border-coral/40 bg-coral-wash px-3 py-2.5 text-[13px] text-coral-ink">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div><b>Gemini is not configured.</b> Set <code className="mono">GEMINI_API_KEY</code> (and optionally <code className="mono">GEMINI_MODEL</code>) in the server environment and restart. The analyst never falls back to canned answers.</div>
            </div>
          )}
          {messages.length === 0 && (
            <div className="mx-auto max-w-[640px] py-6">
              <div className="display text-[44px]">Ask the data.</div>
              <p className="mt-2 text-[13.5px] text-ink-2">The analyst calls RALLY’s backend metric functions on every question, at the snapshot you have selected. It can draft tasks and budget or status changes, and nothing is written until you confirm.</p>
              <div className="mt-5 grid gap-2 sm:grid-cols-2">
                {STARTERS.map((s) => <button key={s} onClick={() => send(s)} disabled={!ai.configured || busy} className="rounded-sm border border-rule bg-paper px-3 py-2.5 text-left text-[13px] hover:border-ink disabled:opacity-50">{s}</button>)}
              </div>
              <div className="mt-6 rounded-sm border border-rule bg-canvas/60 p-3">
                <div className="text-[12.5px] font-semibold">Demo workflow: investigate → diagnose → decide → execute</div>
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-[12.5px] text-ink-2">{WORKFLOW.map((w) => <li key={w}>{w}</li>)}<li>Confirm — the task is saved, verified and appears on Tasks.</li></ol>
                <Button size="sm" className="mt-2" onClick={() => send(WORKFLOW[0])} disabled={!ai.configured || busy}>Start step 1</Button>
              </div>
            </div>
          )}
          <div className="mx-auto flex max-w-[760px] flex-col gap-5">
            {messages.map((m) => m.role === "user" ? (
              <div key={m.id} className="ml-auto max-w-[85%] rounded-md bg-ink px-3.5 py-2 text-[13.5px] text-paper">{m.content}</div>
            ) : (
              <div key={m.id} className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-lime"><Sparkles className="h-3.5 w-3.5" /></span>
                <div className="min-w-0 flex-1"><AssistantMessage m={m} onActionResolved={onActionResolved} /></div>
              </div>
            ))}
            {busy && <div className="flex gap-3"><span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm bg-lime"><Sparkles className="h-3.5 w-3.5" /></span><Thinking /></div>}
            {err && <div className="rounded-sm border border-coral/40 bg-coral-wash px-3 py-2 text-[12.5px] text-coral-ink">{err}</div>}
            <div ref={endRef} />
          </div>
        </div>
        {messages.length > 0 && !busy && (
          <div className="flex gap-1.5 overflow-x-auto border-t border-rule px-4 py-2">
            {["Why?", "What should we do?", "What can't the data tell us here?", "Create a task for the owner.", "Confirm"].map((s) => <button key={s} onClick={() => send(s)} disabled={!ai.configured} className="whitespace-nowrap rounded-xs border border-rule px-2 py-1 text-[12px] text-ink-2 hover:border-ink hover:text-ink disabled:opacity-50">{s}</button>)}
          </div>
        )}
        <form className="flex items-end gap-2 border-t border-rule p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1} placeholder={ai.configured ? "Ask about campaigns, funnel, budget, targets or tasks…" : "Configure GEMINI_API_KEY to use the analyst"} disabled={!ai.configured}
            className="max-h-40 min-h-[40px] resize-none" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} aria-label="Message the analyst" />
          <Button type="submit" variant="primary" size="icon" className="h-10 w-10" disabled={!input.trim() || busy || !ai.configured} aria-label="Send"><ArrowUp className="h-4 w-4" /></Button>
        </form>
      </section>

      <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto xl:flex">
        <div className="panel p-3">
          <div className="text-[12.5px] font-semibold">Context for every answer</div>
          <dl className="mt-2 space-y-1.5 text-[12px]">
            <div className="flex justify-between"><dt className="text-ink-3">Snapshot</dt><dd className="mono">end of {asOf} IST</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">Model</dt><dd className="mono">{ai.model}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">API key</dt><dd>{ai.configured ? <Badge tone="good">server only</Badge> : <Badge tone="coral">missing</Badge>}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-3">Data refresh</dt><dd>every message</dd></div>
          </dl>
          <p className="mt-2 text-[11.5px] text-ink-3">Change the snapshot in the top bar to ask about a different day. Earlier numbers in a conversation are never reused.</p>
        </div>
        <div className="panel p-3 text-[12px]">
          <div className="text-[12.5px] font-semibold">Tools the analyst can call</div>
          <ul className="mono mt-2 space-y-0.5 text-[11px] text-ink-2">
            {["get_growth_snapshot", "get_funnel_metrics", "get_budget_performance", "compare_campaigns", "get_campaign_performance", "get_underperforming_campaigns", "get_registration_status_breakdown", "get_trend", "list_experiments", "get_experiment_performance", "list_tasks", "get_targets", "get_scenario_forecast", "get_insights", "get_data_quality_report", "calculate"].map((t) => <li key={t}>{t}</li>)}
          </ul>
          <div className="mt-2 text-[12.5px] font-semibold">Proposes (needs your confirmation)</div>
          <ul className="mono mt-1 space-y-0.5 text-[11px] text-ink-2"><li>propose_task</li><li>propose_campaign_budget_change</li><li>propose_campaign_status_change</li><li>propose_experiment_status_change</li></ul>
        </div>
        <div className="panel p-3 text-[12px]">
          <div className="text-[12.5px] font-semibold">Questions the data can’t answer</div>
          <p className="mt-1 text-ink-2">Try one to see an honest refusal:</p>
          {["What was the gender split of our attendees?", "What revenue did Creator Partners generate?", "How many unique people did Paid Social reach?"].map((q) => <button key={q} onClick={() => send(q)} disabled={!ai.configured || busy} className="mt-1.5 block w-full rounded-xs border border-rule px-2 py-1.5 text-left hover:border-ink disabled:opacity-50">{q}</button>)}
        </div>
      </aside>
    </div>
  );
}
