"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, RefreshCw } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";

export function StrategyControls({ presenter, city, festival }: { presenter: string; city: string; festival: string }) {
  const router = useRouter();
  const [name, setName] = useState(presenter);
  const [c, setC] = useState(city);
  const [f, setF] = useState(festival);
  const [v, setV] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const r = await fetch("/api/scenario", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ presenter_name: name, city: c, festival_name: f }) });
    setBusy(false);
    if (!r.ok) { setMsg((await r.json()).error); return; }
    setV((x) => x + 1); setMsg("Saved. Preview refreshed."); router.refresh();
  };
  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={save} className="panel flex flex-col gap-3 p-4">
        <div className="text-[13.5px] font-semibold">Slide 1 details</div>
        <Field label="Your name (required on slide 1)"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Priya Sharma" /></Field>
        <Field label="Festival city"><Input value={c} onChange={(e) => setC(e.target.value)} /></Field>
        <Field label="Festival name"><Input value={f} onChange={(e) => setF(e.target.value)} /></Field>
        <div className="flex items-center gap-2"><Button type="submit" variant="primary" size="sm" loading={busy}>Save & refresh</Button>{msg && <span className="text-[12px] text-ink-2">{msg}</span>}</div>
      </form>
      <div className="flex gap-2">
        <Button asChild variant="accent"><a href="/api/strategy/pdf"><Download className="h-4 w-4" /> Download PDF (3 slides)</a></Button>
        <Button variant="ghost" onClick={() => setV((x) => x + 1)}><RefreshCw className="h-4 w-4" /> Refresh</Button>
      </div>
      <div className="panel overflow-hidden">
        <iframe key={v} title="Strategy brief preview" src={`/api/strategy/pdf?inline=1&v=${v}#view=FitH`} className="h-[620px] w-full bg-sunk" />
      </div>
    </div>
  );
}
