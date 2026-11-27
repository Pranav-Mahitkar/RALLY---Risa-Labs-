"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import type { Audience, CitySource, Scenario } from "@/lib/analytics/forecast";
import { Button, Field, Input, KindTag, Textarea } from "@/components/ui";

const pctIn = (v: number | null) => (v == null ? "" : String(Math.round(v * 10000) / 100));
const pctOut = (s: string) => (s.trim() === "" ? null : Number(s) / 100);
const numOut = (s: string) => (s.trim() === "" ? null : Number(s));

export function ScenarioEditor({ s, observed }: { s: Scenario; observed: { cpr: number | null; show: number | null; walk: number | null; idreg: number | null } }) {
  const router = useRouter();
  const [v, setV] = useState({
    presenter_name: s.presenter_name, city: s.city, festival_name: s.festival_name, festival_start: s.festival_start ?? "", festival_end: s.festival_end ?? "",
    venue_capacity_unique: s.venue_capacity_unique == null ? "" : String(s.venue_capacity_unique), base_budget_inr: String(s.base_budget_inr), stretch_budget_inr: s.stretch_budget_inr == null ? "" : String(s.stretch_budget_inr),
    cpr_override_inr: s.cpr_override_inr == null ? "" : String(s.cpr_override_inr), show_rate_override: pctIn(s.show_rate_override), walkin_uplift_override: pctIn(s.walkin_uplift_override),
    identified_to_reg_override: pctIn(s.identified_to_reg_override), stretch_show_rate_uplift_pp: String(s.stretch_show_rate_uplift_pp),
  });
  const [aud, setAud] = useState<Audience[]>(s.audiences);
  const [src, setSrc] = useState<CitySource[]>(s.city_sources);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setMsg(null);
    const body = {
      presenter_name: v.presenter_name, city: v.city, festival_name: v.festival_name, festival_start: v.festival_start || null, festival_end: v.festival_end || null,
      venue_capacity_unique: numOut(v.venue_capacity_unique), base_budget_inr: Number(v.base_budget_inr), stretch_budget_inr: numOut(v.stretch_budget_inr),
      cpr_override_inr: numOut(v.cpr_override_inr), show_rate_override: pctOut(v.show_rate_override), walkin_uplift_override: pctOut(v.walkin_uplift_override),
      identified_to_reg_override: pctOut(v.identified_to_reg_override), stretch_show_rate_uplift_pp: Number(v.stretch_show_rate_uplift_pp),
      audiences: aud.map((a) => ({ ...a, size_assumption: a.size_assumption == null || Number.isNaN(a.size_assumption) ? null : Math.round(a.size_assumption), priority: Number(a.priority) || 9 })),
      city_sources: src.filter((x) => x.url.trim()),
    };
    const res = await fetch("/api/scenario", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg(`${j.error}${j.issues ? ": " + j.issues.map((i: { path: string; message: string }) => `${i.path} ${i.message}`).join("; ") : ""}`); return; }
    setMsg("Saved. The forecast, Strategy Brief and AI analyst now use these assumptions."); router.refresh();
  };
  const obs = (x: number | null, pct = true) => (x == null ? "—" : pct ? `${(x * 100).toFixed(1)}%` : `₹${x.toFixed(2)}`);
  return (
    <div className="flex flex-col gap-5 p-4">
      <div>
        <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">Future festival <KindTag kind="assumption" /></div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Field label="Festival name" className="lg:col-span-2"><Input value={v.festival_name} onChange={set("festival_name")} /></Field>
          <Field label="City"><Input value={v.city} onChange={set("city")} /></Field>
          <Field label="Start date"><Input type="date" className="mono" value={v.festival_start} onChange={set("festival_start")} /></Field>
          <Field label="End date"><Input type="date" className="mono" value={v.festival_end} onChange={set("festival_end")} /></Field>
          <Field label="Presenter name (slide 1)"><Input value={v.presenter_name} onChange={set("presenter_name")} /></Field>
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">Budget, capacity and conversion <KindTag kind="assumption" /></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Venue capacity — unique attendees" hint="No capacity field exists in the source. Leave blank for uncapped."><Input inputMode="numeric" className="mono" placeholder="not set" value={v.venue_capacity_unique} onChange={set("venue_capacity_unique")} /></Field>
          <Field label="Base marketing budget (₹)"><Input inputMode="numeric" className="mono" value={v.base_budget_inr} onChange={set("base_budget_inr")} /></Field>
          <Field label="Stretch budget (₹)" hint="Blank = base + funded experiment budgets"><Input inputMode="numeric" className="mono" placeholder="auto" value={v.stretch_budget_inr} onChange={set("stretch_budget_inr")} /></Field>
          <Field label="Stretch show-up improvement (pp)"><Input inputMode="decimal" className="mono" value={v.stretch_show_rate_uplift_pp} onChange={set("stretch_show_rate_uplift_pp")} /></Field>
          <Field label="Cost per registration override (₹)" hint={`Observed 2025: ${obs(observed.cpr, false)}`}><Input inputMode="decimal" className="mono" placeholder="use observed" value={v.cpr_override_inr} onChange={set("cpr_override_inr")} /></Field>
          <Field label="Registration → attendance override (%)" hint={`Observed 2025: ${obs(observed.show)}`}><Input inputMode="decimal" className="mono" placeholder="use observed" value={v.show_rate_override} onChange={set("show_rate_override")} /></Field>
          <Field label="Walk-in uplift override (%)" hint={`Observed 2025: ${obs(observed.walk)}`}><Input inputMode="decimal" className="mono" placeholder="use observed" value={v.walkin_uplift_override} onChange={set("walkin_uplift_override")} /></Field>
          <Field label="Identified → registered override (%)" hint={`Observed 2025: ${obs(observed.idreg)}`}><Input inputMode="decimal" className="mono" placeholder="use observed" value={v.identified_to_reg_override} onChange={set("identified_to_reg_override")} /></Field>
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">Target audiences <KindTag kind="assumption" /></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[12.5px]">
            <thead><tr className="border-b border-rule-2 text-left">{["Priority", "Audience", "Size (people)", "Size basis", "Why prioritise", ""].map((h) => <th key={h} className="meta px-2 py-1.5 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {aud.map((a, i) => (
                <tr key={a.key} className="border-b border-rule align-top">
                  <td className="w-16 px-2 py-1.5"><Input className="mono" value={a.priority} onChange={(e) => setAud(aud.map((x, j) => (j === i ? { ...x, priority: Number(e.target.value) } : x)))} /></td>
                  <td className="w-56 px-2 py-1.5"><Textarea rows={2} value={a.name} onChange={(e) => setAud(aud.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></td>
                  <td className="w-28 px-2 py-1.5"><Input className="mono" placeholder="not sized" value={a.size_assumption ?? ""} onChange={(e) => setAud(aud.map((x, j) => (j === i ? { ...x, size_assumption: e.target.value === "" ? null : Number(e.target.value) } : x)))} /></td>
                  <td className="px-2 py-1.5"><Textarea rows={2} value={a.size_basis} onChange={(e) => setAud(aud.map((x, j) => (j === i ? { ...x, size_basis: e.target.value } : x)))} /></td>
                  <td className="px-2 py-1.5"><Textarea rows={2} value={a.why} onChange={(e) => setAud(aud.map((x, j) => (j === i ? { ...x, why: e.target.value } : x)))} /></td>
                  <td className="px-1 py-1.5"><Button size="icon" variant="ghost" aria-label="Remove audience" onClick={() => setAud(aud.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAud([...aud, { key: `a${Date.now()}`, name: "New audience", size_assumption: null, size_basis: "", why: "", channels: [], priority: aud.length + 1 }])}><Plus className="h-3.5 w-3.5" /> Add audience</Button>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">City justification sources <span className="meta font-normal">external, linked: verify before presenting</span></div>
        <div className="flex flex-col gap-2">
          {src.map((x, i) => (
            <div key={i} className="grid gap-2 rounded-sm border border-rule p-2 md:grid-cols-[2fr_1fr_1.4fr_auto]">
              <Textarea rows={2} value={x.fact} onChange={(e) => setSrc(src.map((y, j) => (j === i ? { ...y, fact: e.target.value } : y)))} aria-label="Fact" />
              <Input value={x.title} onChange={(e) => setSrc(src.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} aria-label="Source title" />
              <Input className="mono text-[11.5px]" value={x.url} onChange={(e) => setSrc(src.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} aria-label="Source URL" />
              <Button size="icon" variant="ghost" aria-label="Remove source" onClick={() => setSrc(src.filter((_, j) => j !== i))}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
          <Button size="sm" variant="ghost" className="self-start" onClick={() => setSrc([...src, { fact: "", title: "", url: "https://" }])}><Plus className="h-3.5 w-3.5" /> Add source</Button>
        </div>
      </div>
      <div className="flex items-center gap-3 border-t border-rule pt-3"><Button variant="primary" onClick={save} loading={busy}>Save assumptions</Button>{msg && <span className="text-[12.5px] text-ink-2">{msg}</span>}</div>
    </div>
  );
}
