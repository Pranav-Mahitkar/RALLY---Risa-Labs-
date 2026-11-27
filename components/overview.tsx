import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { FunnelMetrics, GrowthSnapshot, Kpi } from "@/lib/analytics/metrics";
import { fmtInr, fmtInt, fmtPct, fmtDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { KindTag, ProgressBar, Tip } from "@/components/ui";

/**
 * The turnstile — the one bold moment on the Overview. A gate counter for
 * verified external attendees, with the identified → registered → admitted
 * pipeline plotted against the attendance goal on a single scale.
 */
export function Turnstile({ snap }: { snap: GrowthSnapshot }) {
  const t = snap.targets;
  const c = snap.counts;
  const goal = t?.unique_external_visitors_goal ?? null;
  const scaleMax = Math.max(c.identified, t?.identified_external_people_goal ?? 0, goal ?? 0, 1) * 1.04;
  const pos = (v: number) => `${(v / scaleMax) * 100}%`;
  const preEvent = snap.event ? snap.snapshot.asOf < snap.event.event_start_date : false;
  const daysToEvent = snap.event ? Math.round((Date.parse(snap.event.event_start_date) - Date.parse(snap.snapshot.asOf)) / 864e5) : null;
  const gap = goal != null ? goal - c.attendees : null;
  return (
    <section className="panel relative overflow-hidden" aria-label="Verified attendance">
      <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="p-5 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[15px] font-semibold">Verified external attendees</h1>
            <KindTag kind="people" />
            <span className="meta">{snap.snapshot.label}</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
            <div className="display num text-[92px] sm:text-[112px]">{fmtInt(c.attendees)}</div>
            <div className="mb-3 flex flex-col gap-0.5">
              <div className="text-[15px]"><span className="text-ink-3">of</span> <span className="mono font-medium">{goal != null ? fmtInt(goal) : "—"}</span> <span className="text-ink-3">goal</span></div>
              <div className="mono text-[12.5px] text-ink-2">{t?.target_version ?? "No target in effect"}</div>
              {gap != null && (
                <div className={cn("mt-1 inline-flex w-fit items-center gap-1 rounded-xs px-1.5 py-0.5 text-[12px] font-medium", gap > 0 ? "bg-coral-wash text-coral-ink" : "bg-lime text-ink")}>
                  {gap > 0 ? `${fmtInt(gap)} to go` : `${fmtInt(-gap)} above goal`}
                </div>
              )}
            </div>
          </div>

          {/* Pipeline track on one people scale */}
          <div className="mt-5">
            <div className="relative h-11">
              <div className="absolute inset-x-0 top-[18px] h-[10px] rounded-[2px] bg-sunk hatch" />
              <div className="meter-fill absolute left-0 top-[18px] h-[10px] rounded-l-[2px] bg-rule-2" style={{ width: pos(c.identified) }} title={`Identified ${fmtInt(c.identified)}`} />
              <div className="meter-fill absolute left-0 top-[18px] h-[10px] bg-ink-3" style={{ width: pos(c.registrants), animationDelay: "120ms" }} title={`Registrants ${fmtInt(c.registrants)}`} />
              <div className="meter-fill absolute left-0 top-[16px] h-[14px] rounded-[2px] bg-lime ring-1 ring-ink" style={{ width: pos(c.attendees), animationDelay: "240ms" }} title={`Verified attendees ${fmtInt(c.attendees)}`} />
              {goal != null && (
                <div className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: pos(goal) }}>
                  <span className="mono whitespace-nowrap rounded-xs bg-ink px-1 text-[10.5px] text-paper">goal {fmtInt(goal)}</span>
                  <span className="h-[30px] w-[2px] bg-ink" />
                </div>
              )}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-3 text-[12px]">
              <Legend swatch="bg-rule-2" label="Identified external people" value={fmtInt(c.identified)} />
              <Legend swatch="bg-ink-3" label="Distinct registrants" value={fmtInt(c.registrants)} />
              <Legend swatch="bg-lime ring-1 ring-ink" label="Verified at the gate" value={fmtInt(c.attendees)} />
            </div>
          </div>
        </div>
        <div className="flex flex-col justify-between gap-4 border-t border-rule bg-canvas/50 p-5 lg:border-l lg:border-t-0">
          <div>
            <div className="meta">Event</div>
            <div className="mt-1 text-[14px] font-semibold">{snap.event?.event_name}</div>
            <div className="mono text-[12px] text-ink-2">{snap.event ? `${fmtDate(snap.event.event_start_date)} – ${fmtDate(snap.event.event_end_date, "long")}` : ""}</div>
            <div className="mt-2 text-[12.5px] text-ink-2">
              {preEvent ? <><span className="mono font-medium text-ink">{daysToEvent}</span> days to gates opening. Attendance shows zero until admissions happen.</> : <>Gates {snap.snapshot.asOf <= (snap.event?.event_end_date ?? "") ? "are open" : "closed"}. {fmtInt(c.walkin_attendees)} of the attendees are walk-ins without a registration.</>}
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-[12.5px]">
            <Stat label="Confirmed registrants" value={fmtInt(c.confirmed)} tip="Distinct external people whose latest registration status is confirmed." />
            <Stat label="Active registrants" value={fmtInt(c.active)} tip="Latest status is not cancelled." />
            <Stat label="Registered → admitted" value={c.registrants ? fmtPct(c.registered_attendees / c.registrants) : "—"} tip={`${fmtInt(c.registered_attendees)} registrants with a verified admission ÷ ${fmtInt(c.registrants)} registrants`} />
            <Stat label="Walk-ins" value={fmtInt(c.walkin_attendees)} tip="Verified external attendees with no registration — unattributed, acquisition cost unknown." />
          </dl>
        </div>
      </div>
    </section>
  );
}
function Legend({ swatch, label, value }: { swatch: string; label: string; value: string }) {
  return <div className="flex items-start gap-1.5"><span className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-[2px]", swatch)} /><div><div className="text-ink-2">{label}</div><div className="mono text-[13px] font-medium">{value}</div></div></div>;
}
function Stat({ label, value, tip }: { label: string; value: string; tip: string }) {
  return <Tip content={tip}><div className="cursor-help"><dt className="text-ink-3">{label}</dt><dd className="mono text-[15px] font-medium">{value}</dd></div></Tip>;
}

// ------------------------------------------------------------------ KPI grid
export function KpiGrid({ kpis }: { kpis: Kpi[] }) {
  const order = ["registrants", "identified", "spend", "remaining_budget", "attendance_achievement"];
  const list = order.map((k) => kpis.find((x) => x.key === k)!).filter(Boolean);
  return (
    <section className="panel grid grid-cols-1 divide-y divide-rule sm:grid-cols-2 sm:divide-x xl:grid-cols-5 xl:divide-y-0" aria-label="Key metrics">
      {list.map((k) => <KpiCell key={k.key} k={k} />)}
    </section>
  );
}
function KpiCell({ k }: { k: Kpi }) {
  const f = (v: number | null) => (v == null ? "—" : k.unit === "inr" ? fmtInr(v) : k.unit === "pct" ? fmtPct(v) : fmtInt(v));
  const delta = k.prior7 != null ? k.value - k.prior7 : null;
  const isSpend = k.key === "spend" || k.key === "remaining_budget";
  const over = k.key === "spend" && k.target != null && k.value > k.target;
  const behind = k.expected != null && k.value < k.expected * 0.95 && !isSpend;
  const tone: "ink" | "lime" | "coral" | "amber" = over ? "coral" : k.key === "remaining_budget" ? ((k.progress ?? 1) < 0.1 ? "amber" : "ink") : (k.progress ?? 0) >= 1 ? "lime" : behind ? "amber" : "ink";
  return (
    <div className="flex flex-col gap-2 p-4">
      <Tip content={k.definition}><div className="cursor-help text-[12.5px] font-medium text-ink-2">{k.label}</div></Tip>
      <div className="flex items-baseline gap-2">
        <span className="num text-[28px] font-semibold leading-none tracking-tight">{f(k.value)}</span>
        {k.target != null && k.key !== "attendance_achievement" && <span className="mono text-[11.5px] text-ink-3">/ {f(k.target)}</span>}
      </div>
      <ProgressBar value={k.key === "remaining_budget" ? k.progress : k.progress} marker={k.expected != null && k.target ? k.expected / k.target : null} tone={tone} />
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11.5px]">
        <span className="mono text-ink-2">
          {k.key === "remaining_budget" ? `${fmtPct(k.progress)} left` : k.key === "attendance_achievement" ? (k.diff != null ? `${k.diff >= 0 ? "+" : "−"}${fmtInt(Math.abs(k.diff))} vs goal` : "—") : k.diff != null ? `${k.diff >= 0 ? "+" : "−"}${k.unit === "inr" ? fmtInr(Math.abs(k.diff)) : fmtInt(Math.abs(k.diff))} vs target` : "No target"}
        </span>
        {delta != null && k.key !== "attendance_achievement" && (
          <span className={cn("mono inline-flex items-center gap-0.5", delta === 0 ? "text-ink-3" : "text-ink-2")} title="Change over the previous 7 days">
            {delta > 0 ? <ArrowUpRight className="h-3 w-3" /> : delta < 0 ? <ArrowDownRight className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
            {k.unit === "inr" ? fmtInr(Math.abs(delta), { compact: true }) : fmtInt(Math.abs(delta))} 7d
          </span>
        )}
      </div>
      {k.expected != null && (
        <div className={cn("text-[11.5px]", behind ? "text-[#8a5a0b]" : "text-ink-3")}>
          {isSpend ? "Linear pacing" : "Expected by now"}: <span className="mono">{f(k.expected)}</span>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ funnel
export function Funnel({ f }: { f: FunnelMetrics }) {
  const a = Object.fromEntries(f.anonymous.map((s) => [s.key, s]));
  const p = Object.fromEntries(f.people.map((s) => [s.key, s]));
  const st = Object.fromEntries(f.steps.map((s) => [`${s.from}>${s.to}`, s]));
  const anonMax = Math.max(a.impressions.value, 1);
  const peopleMax = Math.max(p.identified.value, 1);
  const anonRows = [a.impressions, a.clicks, a.sessions, a.starts];
  const peopleRows = [p.identified, p.registrants, p.attendees];
  const anonSteps = [st["impressions>clicks"], st["clicks>sessions"], st["sessions>starts"]];
  const peopleSteps = [st["identified>registrants"], st["registrants>attendees"]];
  const bottleneckKey = f.bottleneck ? `${f.bottleneck.from}>${f.bottleneck.to}` : null;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <div className="mb-2 flex items-center gap-2"><span className="text-[12.5px] font-semibold">Marketing activity</span><KindTag kind="anonymous" /></div>
        <p className="mb-3 text-[11.5px] text-ink-3">Platform event counts. Not people, and not comparable with the people stages on the right.</p>
        <ol className="flex flex-col">
          {anonRows.map((s, i) => (
            <li key={s.key}>
              <FunnelBar label={s.label} value={s.value} width={Math.max(0.025, Math.sqrt(s.value / anonMax))} kind="anon" note={s.note} />
              {anonSteps[i] && <StepChip s={anonSteps[i]} />}
            </li>
          ))}
        </ol>
        <div className="mt-3 flex items-baseline justify-between border-t border-dashed border-rule-2 pt-2 text-[12px]">
          <span className="text-ink-2">Reported reach, summed by day</span><span className="mono">{fmtInt(a.reach.value)}</span>
        </div>
        <p className="text-[11px] text-ink-3">Cross-day overlap is unknown, so this is not unique people. Bars use a square-root scale so small stages stay visible.</p>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2"><span className="text-[12.5px] font-semibold">Identified people</span><KindTag kind="people" /></div>
        <p className="mb-3 text-[11.5px] text-ink-3">Distinct external person IDs. Each conversion shows its numerator and denominator.</p>
        <ol className="flex flex-col">
          {peopleRows.map((s, i) => (
            <li key={s.key}>
              <FunnelBar label={s.label} value={s.value} width={Math.max(0.025, s.value / peopleMax)} kind={s.key === "attendees" ? "goal" : "people"} note={s.note} />
              {peopleSteps[i] && <StepChip s={peopleSteps[i]} bottleneck={`${peopleSteps[i].from}>${peopleSteps[i].to}` === bottleneckKey} />}
            </li>
          ))}
        </ol>
        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-dashed border-rule-2 pt-2 text-[12px]">
          <div><div className="text-ink-3">Identified who started a form</div><div className="mono">{fmtInt(f.extras.identified_registration_starters)}</div></div>
          <div><div className="text-ink-3">Registrants admitted</div><div className="mono">{fmtInt(f.extras.registered_attendees)}</div></div>
          <div><div className="text-ink-3">Walk-in attendees</div><div className="mono">{fmtInt(f.extras.walkin_attendees)}</div></div>
        </div>
      </div>
    </div>
  );
}
function FunnelBar({ label, value, width, kind, note }: { label: string; value: number; width: number; kind: "anon" | "people" | "goal"; note: string }) {
  return (
    <Tip content={note}>
      <div className="group flex cursor-help items-center gap-3 py-1">
        <div className="relative h-7 flex-1">
          <div className={cn("absolute inset-y-0 left-0 rounded-[2px]", kind === "anon" ? "border border-ink-3/50 bg-sunk hatch" : kind === "goal" ? "bg-lime ring-1 ring-ink" : "bg-ink")} style={{ width: `${width * 100}%` }} />
          <span className={cn("absolute left-2 top-1/2 -translate-y-1/2 whitespace-nowrap text-[12px] font-medium", kind === "people" && width > 0.45 ? "text-paper" : "text-ink")}>{label}</span>
        </div>
        <span className="mono w-[86px] text-right text-[13px] font-medium">{fmtInt(value)}</span>
      </div>
    </Tip>
  );
}
function StepChip({ s, bottleneck }: { s: FunnelMetrics["steps"][number]; bottleneck?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5 pl-3">
      <span className="h-3 w-px bg-rule-2" />
      <Tip content={s.label}>
        <span className={cn("mono cursor-help rounded-xs px-1.5 py-0.5 text-[11px]", bottleneck ? "bg-coral-wash text-coral-ink" : "bg-sunk text-ink-2")}>
          {s.rate != null ? fmtPct(s.rate) : "—"} <span className="text-ink-3">= {fmtInt(s.numerator)} ÷ {fmtInt(s.denominator)}</span>
        </span>
      </Tip>
      {bottleneck && <span className="text-[11px] font-medium text-coral-ink">largest drop-off: {fmtInt(s.denominator - s.numerator)} people</span>}
    </div>
  );
}
