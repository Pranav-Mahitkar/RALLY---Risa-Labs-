import type { ScenarioForecast } from "@/lib/analytics/forecast";
import { ForecastBars } from "@/components/charts";
import { KindTag } from "@/components/ui";
import { fmtInr, fmtInt, fmtPct } from "@/lib/format";

export function ForecastView({ f }: { f: ScenarioForecast }) {
  const fmtParam = (key: string, v: number | null) => v == null ? "not set" : key === "cpr" || key === "base_budget" ? fmtInr(v, { decimals: true }) : key === "cap" ? fmtInt(v) : fmtPct(v);
  const rows: [string, (c: ScenarioForecast["base"]) => string][] = [
    ["Marketing budget", (c) => fmtInr(c.budget)],
    ["Implied impressions (2025 ratio)", (c) => fmtInt(c.impressions_implied)],
    ["Implied clicks (2025 ratio)", (c) => fmtInt(c.clicks_implied)],
    ["Identified people needed", (c) => fmtInt(c.identified_needed)],
    ["Registrations", (c) => fmtInt(c.registrations)],
    ["Verified attendees (uncapped)", (c) => fmtInt(c.attendees_uncapped)],
    ["Verified attendees", (c) => fmtInt(c.attendees)],
    ["Cost per registration", (c) => fmtInr(c.cost_per_registration)],
    ["Cost per verified attendee", (c) => fmtInr(c.cost_per_attendee)],
    ["Penetration of sized audiences", (c) => fmtPct(c.audience_penetration, 1)],
    ["Capacity utilisation", (c) => (c.capacity_utilisation == null ? "capacity not set" : fmtPct(c.capacity_utilisation))],
  ];
  return (
    <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="flex flex-col gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">Model inputs</div>
          <table className="w-full text-[12.5px]"><tbody>
            {f.params.map((p) => <tr key={p.key} className="border-b border-rule"><td className="py-1.5 pr-2">{p.label}<div className="text-[11px] text-ink-3">{p.note}</div></td><td className="mono py-1.5 text-right">{fmtParam(p.key, p.value)}</td><td className="py-1.5 pl-2 text-right"><KindTag kind={p.source} /></td></tr>)}
          </tbody></table>
        </div>
        <div>
          <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold">Observed benchmark <KindTag kind="observed" /></div>
          <p className="text-[12px] text-ink-2">{f.benchmark.label}: {fmtInr(f.benchmark.spend)} net spend → {fmtInt(f.benchmark.identified)} identified → {fmtInt(f.benchmark.registrants)} registrants → {fmtInt(f.benchmark.attendees)} verified attendees ({fmtInt(f.benchmark.walkin_attendees)} walk-ins).</p>
        </div>
        {f.warnings.length > 0 && <ul className="space-y-1">{f.warnings.map((w) => <li key={w} className="rounded-xs bg-amber-wash px-2.5 py-1.5 text-[12px] text-[#7a4f0a]">{w}</li>)}</ul>}
      </div>
      <div className="flex flex-col gap-4">
        <ForecastBars rows={[{ label: "2025 observed", value: f.benchmark.attendees, kind: "observed", cap: f.scenario.venue_capacity_unique }, { label: "Base case", value: f.base.attendees, kind: "projection" }, { label: "Stretch target", value: f.stretch.attendees, kind: "projection" }]} />
        <table className="w-full text-[12.5px]">
          <thead><tr className="border-b border-rule-2"><th className="meta py-1.5 text-left font-normal">Projection</th><th className="py-1.5 text-right text-[12.5px] font-semibold">Base case</th><th className="py-1.5 text-right text-[12.5px] font-semibold">Stretch</th></tr></thead>
          <tbody>{rows.map(([k, g]) => <tr key={k} className="border-b border-rule"><td className="py-1.5 text-ink-2">{k}</td><td className="mono py-1.5 text-right">{g(f.base)}</td><td className="mono py-1.5 text-right">{g(f.stretch)}</td></tr>)}</tbody>
        </table>
        <div className="grid gap-2 text-[11.5px] text-ink-2 md:grid-cols-2">
          <div><div className="mb-0.5 font-medium text-ink">Base case arithmetic</div>{f.base.steps.map((s) => <p key={s} className="mono leading-snug">{s}</p>)}</div>
          <div><div className="mb-0.5 font-medium text-ink">Stretch arithmetic</div>{f.stretch.steps.map((s) => <p key={s} className="mono leading-snug">{s}</p>)}</div>
        </div>
      </div>
    </div>
  );
}
