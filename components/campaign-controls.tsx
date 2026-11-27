"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { AssistantMessage, Thinking } from "@/components/ai-message";
import type { AnalystMessage } from "@/lib/ai/analyst";
import { CAMPAIGN_STATUSES } from "@/lib/schemas";

export function QuickControls({ id, status, budget, notes, team, ownerId }: { id: string; status: string; budget: number | null; notes: string | null; team: { owner_id: string; owner_name: string }[]; ownerId: string | null }) {
  const router = useRouter();
  const [s, setS] = useState(status);
  const [b, setB] = useState(budget == null ? "" : String(budget));
  const [o, setO] = useState(ownerId ?? "");
  const [n, setN] = useState(notes ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const dirty = s !== status || b !== (budget == null ? "" : String(budget)) || n !== (notes ?? "") || o !== (ownerId ?? "");
  const save = async () => {
    if (b !== "" && !/^\d+$/.test(b)) { setMsg("Budget must be a whole number of rupees."); return; }
    setBusy(true); setMsg(null);
    const res = await fetch(`/api/campaigns/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: s, budget_inr: b === "" ? null : Number(b), notes: n || null, owner_id: o || null }) });
    setBusy(false);
    if (!res.ok) { setMsg((await res.json()).error); return; }
    setMsg("Saved."); router.refresh();
  };
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Status"><Select value={s} onChange={(e) => setS(e.target.value)}>{CAMPAIGN_STATUSES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label="Owner"><Select value={o} onChange={(e) => setO(e.target.value)}><option value="">Unassigned</option>{team.map((t) => <option key={t.owner_id} value={t.owner_id}>{t.owner_name}</option>)}</Select></Field>
        <Field label="Budget allocation (₹)" className="col-span-2" hint="App planning field, not a source value. Powers budget-limit alerts."><Input className="mono" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value)} placeholder="Not set" /></Field>
        <Field label="Notes" className="col-span-2"><Textarea rows={3} value={n} onChange={(e) => setN(e.target.value)} /></Field>
      </div>
      <div className="flex items-center gap-2"><Button size="sm" variant="primary" onClick={save} disabled={!dirty} loading={busy}>Save changes</Button>{msg && <span className="text-[12px] text-ink-2">{msg}</span>}</div>
    </div>
  );
}

export function AiDiagnosis({ campaignName, aiConfigured }: { campaignName: string; aiConfigured: boolean }) {
  const [m, setM] = useState<AnalystMessage | null>(null);
  const [cid, setCid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true); setErr(null);
    const res = await fetch("/api/ai/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: `Diagnose the ${campaignName} campaign at the current snapshot. Compare its funnel, costs and registration-to-attendance rate with the other campaigns, identify its main bottleneck, and say what the evidence cannot establish. Recommend one measurable next step.` }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(j.error ?? "Request failed"); return; }
    setM(j.message); setCid(j.conversationId);
  };
  return (
    <div className="p-4">
      {!m && !busy && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-[12.5px] text-ink-2">Gemini runs the same backend metric functions as this page, then explains the bottleneck and proposes a next step. Nothing is pre-written.</p>
          <Button size="sm" variant="accent" onClick={run} disabled={!aiConfigured}><Sparkles className="h-3.5 w-3.5" /> Run AI diagnosis</Button>
          {!aiConfigured && <p className="text-[12px] text-coral-ink">GEMINI_API_KEY is not set on the server, so the analyst is unavailable. See Settings.</p>}
        </div>
      )}
      {busy && <Thinking label="Analysing campaign" />}
      {err && <p className="text-[12.5px] text-coral-ink">{err}</p>}
      {m && <><AssistantMessage m={m} />{cid && <Link href={`/analyst?c=${cid}`} className="link mt-3 inline-block text-[12.5px]">Continue this conversation in the analyst</Link>}</>}
    </div>
  );
}
