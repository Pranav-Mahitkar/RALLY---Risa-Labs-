"use client";

import { useMemo, useState } from "react";
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { TrendPoint } from "@/lib/analytics/metrics";
import { fmtDate, fmtInr, fmtInt, fmtPct } from "@/lib/format";
import { Select, Tabs, TabsList, TabsTrigger } from "@/components/ui";

/* Chart tokens: two validated categorical slots (blue, olive-lime), ink for single series, neutral references. */
export const C = { s1: "#2e72c9", s2: "#6e8f00", ink: "#1a1b18", ref: "#7b7c72", grid: "#e2e0d6", coral: "#f2593a", amber: "#e9a23b", lime: "#c8f03c" };
const axis = { stroke: C.ref, fontSize: 11, fontFamily: "IBM Plex Mono, monospace", tickLine: false, axisLine: false } as const;
const shortDay = (d: string) => fmtDate(d);

function TipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string; dash?: boolean }[] }) {
  return (
    <div className="min-w-[180px] rounded-sm border border-rule-2 bg-paper px-2.5 py-2 text-[12px] shadow-[0_8px_24px_-12px_rgba(26,27,24,.35)]">
      <div className="mono mb-1 text-[11px] text-ink-3">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-ink-2">
            {r.color && <span className="inline-block h-[3px] w-3" style={{ background: r.dash ? `repeating-linear-gradient(90deg, ${r.color} 0 3px, transparent 3px 5px)` : r.color }} />}
            {r.label}
          </span>
          <span className="mono font-medium text-ink">{r.value}</span>
        </div>
      ))}
    </div>
  );
}
function Legend({ items }: { items: { label: string; color: string; dash?: boolean; box?: boolean }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-ink-2">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className={i.box ? "inline-block h-2.5 w-2.5 rounded-[2px]" : "inline-block h-[3px] w-4"} style={{ background: i.dash ? `repeating-linear-gradient(90deg, ${i.color} 0 4px, transparent 4px 7px)` : i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ target vs actual
export function TargetProgressChart({ data, start, end }: { data: TrendPoint[]; start: string; end: string }) {
  const [metric, setMetric] = useState<"registrants" | "identified" | "attendees">("registrants");
  const total = Math.max(1, (Date.parse(end) - Date.parse(start)) / 864e5);
  const rows = useMemo(() => data.map((p) => {
    const share = Math.min(1, Math.max(0, (Date.parse(p.day) - Date.parse(start)) / 864e5 / total));
    const goal = metric === "registrants" ? p.goal_registrants : metric === "identified" ? p.goal_identified : p.goal_attendees;
    const actual = metric === "registrants" ? p.cum_registrants : metric === "identified" ? p.cum_identified : p.cum_attendees;
    return { day: p.day, actual, goal, pacing: metric === "attendees" || goal == null ? null : Math.round(goal * share) };
  }), [data, metric, start, total]);
  const label = { registrants: "Distinct registrants", identified: "Identified external people", attendees: "Verified external attendees" }[metric];
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={metric} onValueChange={(v) => setMetric(v as typeof metric)}>
          <TabsList><TabsTrigger value="registrants">Registrations</TabsTrigger><TabsTrigger value="identified">Identified</TabsTrigger><TabsTrigger value="attendees">Attendance</TabsTrigger></TabsList>
        </Tabs>
        <Legend items={[{ label: "Actual (cumulative)", color: C.s1 }, { label: "Goal in effect", color: C.ink, dash: true }, ...(metric !== "attendees" ? [{ label: "Linear pacing (assumption)", color: C.ref, dash: true }] : [])]} />
      </div>
      <div className="h-[230px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="day" {...axis} tickFormatter={shortDay} minTickGap={36} />
            <YAxis {...axis} width={44} tickFormatter={(v) => fmtInt(v)} />
            <Tooltip cursor={{ stroke: C.ref, strokeDasharray: "3 3" }} content={({ active, payload, label: l }) => active && payload?.length ? (
              <TipBox title={fmtDate(String(l), "long")} rows={[
                { label, value: fmtInt(payload[0].payload.actual), color: C.s1 },
                { label: "Goal", value: fmtInt(payload[0].payload.goal), color: C.ink, dash: true },
                ...(payload[0].payload.pacing != null ? [{ label: "Pacing", value: fmtInt(payload[0].payload.pacing), color: C.ref, dash: true }] : []),
              ]} />) : null} />
            <Area type="monotone" dataKey="actual" stroke={C.s1} strokeWidth={2} fill={C.s1} fillOpacity={0.08} dot={false} isAnimationActive={false} />
            <Line type="stepAfter" dataKey="goal" stroke={C.ink} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            <Line type="linear" dataKey="pacing" stroke={C.ref} strokeWidth={1.25} strokeDasharray="2 3" dot={false} isAnimationActive={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ daily acquisition
export function DailyAcquisitionChart({ data }: { data: TrendPoint[] }) {
  const rows = data.filter((p) => p.day >= (data.find((x) => x.identified || x.registrants)?.day ?? ""));
  return (
    <div className="flex h-full flex-col gap-2">
      <Legend items={[{ label: "New identified external people", color: C.s1, box: true }, { label: "New registrants", color: C.s2, box: true }]} />
      <div className="h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }} barCategoryGap={1} barGap={0}>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="day" {...axis} tickFormatter={shortDay} minTickGap={36} />
            <YAxis {...axis} width={36} />
            <Tooltip cursor={{ fill: "rgba(26,27,24,.05)" }} content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={fmtDate(String(label), "long")} rows={[{ label: "Identified", value: fmtInt(payload[0].payload.identified), color: C.s1 }, { label: "Registrants", value: fmtInt(payload[0].payload.registrants), color: C.s2 }]} />) : null} />
            <Bar dataKey="identified" fill={C.s1} radius={[2, 2, 0, 0]} isAnimationActive={false} />
            <Bar dataKey="registrants" fill={C.s2} radius={[2, 2, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ attendance
export function AttendanceChart({ data, eventStart }: { data: TrendPoint[]; eventStart: string }) {
  const rows = data.filter((p) => p.day >= eventStart);
  const total = rows.reduce((a, p) => a + p.attendees, 0);
  if (!rows.length || total === 0) {
    return <div className="flex h-[200px] flex-col items-start justify-center gap-1 rounded-sm border border-dashed border-rule-2 px-4">
      <div className="text-[13px] font-semibold">No verified admissions at this snapshot</div>
      <div className="text-[12.5px] text-ink-3">The event opens {fmtDate(eventStart, "long")}. Nothing from the gates is shown before it happened.</div>
    </div>;
  }
  return (
    <div className="h-[200px]">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="day" {...axis} tickFormatter={shortDay} />
          <YAxis {...axis} width={44} tickFormatter={(v) => fmtInt(v)} />
          <Tooltip cursor={{ fill: "rgba(26,27,24,.05)" }} content={({ active, payload, label }) => active && payload?.length ? (
            <TipBox title={fmtDate(String(label), "long")} rows={[{ label: "First verified admissions", value: fmtInt(payload[0].payload.attendees), color: C.ink }, { label: "Cumulative distinct", value: fmtInt(payload[0].payload.cum_attendees), color: C.s2 }, ...(payload[0].payload.goal_attendees ? [{ label: "Goal", value: fmtInt(payload[0].payload.goal_attendees), color: C.ink, dash: true }] : [])]} />) : null} />
          <Bar dataKey="attendees" fill={C.ink} radius={[3, 3, 0, 0]} maxBarSize={48} isAnimationActive={false} />
          <Line dataKey="cum_attendees" stroke={C.s2} strokeWidth={2} dot={{ r: 3, fill: C.s2, stroke: "#fbfaf6", strokeWidth: 2 }} isAnimationActive={false} />
          {rows[0].goal_attendees && <ReferenceLine y={rows[rows.length - 1].goal_attendees!} stroke={C.ink} strokeDasharray="5 4" label={{ value: `goal ${fmtInt(rows[rows.length - 1].goal_attendees)}`, position: "insideTopRight", fontSize: 10.5, fill: C.ink, fontFamily: "IBM Plex Mono" }} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ------------------------------------------------------------------ spend
export function SpendChart({ data }: { data: TrendPoint[] }) {
  const [mode, setMode] = useState<"daily" | "cumulative">("cumulative");
  const rows = data.filter((p) => p.day >= (data.find((x) => x.spend !== 0)?.day ?? ""));
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}><TabsList><TabsTrigger value="cumulative">Cumulative vs budget</TabsTrigger><TabsTrigger value="daily">Daily net spend</TabsTrigger></TabsList></Tabs>
        {mode === "daily" ? <Legend items={[{ label: "Posted spend", color: C.ink, box: true }, { label: "Vendor credit", color: C.coral, box: true }]} /> : <Legend items={[{ label: "Cumulative net spend", color: C.s1 }, { label: "Approved budget in effect", color: C.ink, dash: true }]} />}
      </div>
      <div className="h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          {mode === "daily" ? (
            <BarChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }} barCategoryGap={1}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="day" {...axis} tickFormatter={shortDay} minTickGap={36} />
              <YAxis {...axis} width={48} tickFormatter={(v) => fmtInr(v, { compact: true })} />
              <ReferenceLine y={0} stroke={C.ref} />
              <Tooltip cursor={{ fill: "rgba(26,27,24,.05)" }} content={({ active, payload, label }) => active && payload?.length ? <TipBox title={fmtDate(String(label), "long")} rows={[{ label: "Net spend", value: fmtInr(payload[0].payload.spend), color: payload[0].payload.spend < 0 ? C.coral : C.ink }]} /> : null} />
              <Bar dataKey="spend" radius={[2, 2, 0, 0]} isAnimationActive={false}>
                {rows.map((r) => <Cell key={r.day} fill={r.spend < 0 ? C.coral : C.ink} />)}
              </Bar>
            </BarChart>
          ) : (
            <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="day" {...axis} tickFormatter={shortDay} minTickGap={36} />
              <YAxis {...axis} width={52} tickFormatter={(v) => fmtInr(v, { compact: true })} />
              <Tooltip cursor={{ stroke: C.ref, strokeDasharray: "3 3" }} content={({ active, payload, label }) => active && payload?.length ? <TipBox title={fmtDate(String(label), "long")} rows={[{ label: "Cumulative spend", value: fmtInr(payload[0].payload.cum_spend), color: C.s1 }, { label: "Budget", value: fmtInr(payload[0].payload.budget), color: C.ink, dash: true }]} /> : null} />
              <Line type="monotone" dataKey="cum_spend" stroke={C.s1} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="stepAfter" dataKey="budget" stroke={C.ink} strokeWidth={1.5} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ campaign comparison
type CampRow = { campaign_id: string; campaign_name: string; cost_per_registration: number | null; cost_per_attendee: number | null; registrants: number; attendees: number; registration_to_attendance: number | null; spend: number };
const METRICS = {
  cost_per_attendee: { label: "Cost per verified attendee", fmt: (v: number) => fmtInr(v), lowerBetter: true },
  cost_per_registration: { label: "Cost per registration", fmt: (v: number) => fmtInr(v), lowerBetter: true },
  registration_to_attendance: { label: "Registration → attendance", fmt: (v: number) => fmtPct(v), lowerBetter: false },
  registrants: { label: "Attributed registrants", fmt: (v: number) => fmtInt(v), lowerBetter: false },
  attendees: { label: "Attributed verified attendees", fmt: (v: number) => fmtInt(v), lowerBetter: false },
  spend: { label: "Net spend", fmt: (v: number) => fmtInr(v), lowerBetter: false },
} as const;
export function CampaignComparisonChart({ rows, portfolio }: { rows: CampRow[]; portfolio: Partial<Record<keyof typeof METRICS, number | null>> }) {
  const [m, setM] = useState<keyof typeof METRICS>("cost_per_attendee");
  const def = METRICS[m];
  const data = rows.filter((r) => r[m] != null).map((r) => ({ name: r.campaign_name, id: r.campaign_id, v: r[m] as number })).sort((a, b) => b.v - a.v);
  const ranked = [...data].sort((a, b) => (def.lowerBetter ? a.v - b.v : b.v - a.v));
  const best = ranked[0]?.id, worst = ranked[ranked.length - 1]?.id;
  const avg = portfolio[m] ?? null;
  const showFlags = m !== "spend";
  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={m} onChange={(e) => setM(e.target.value as keyof typeof METRICS)} className="w-auto min-w-[220px]" aria-label="Comparison metric">
          {Object.entries(METRICS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
        </Select>
        <Legend items={[...(showFlags ? [{ label: def.lowerBetter ? "Lowest (best)" : "Highest (best)", color: C.s2, box: true }, { label: "Weakest", color: C.coral, box: true }] : []), ...(avg != null && m !== "spend" ? [{ label: `Campaign average ${def.fmt(avg)}`, color: C.ink, dash: true }] : [])]} />
      </div>
      <div style={{ height: Math.max(180, data.length * 30 + 20) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 64, bottom: 0, left: 0 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke={C.grid} />
            <XAxis type="number" {...axis} tickFormatter={(v) => (m.includes("cost") || m === "spend" ? fmtInr(v, { compact: true }) : m === "registration_to_attendance" ? fmtPct(v, 0) : fmtInt(v))} />
            <YAxis type="category" dataKey="name" {...axis} width={138} tick={{ fill: C.ink, fontSize: 12, fontFamily: "Bricolage Grotesque Variable" }} />
            <Tooltip cursor={{ fill: "rgba(26,27,24,.05)" }} content={({ active, payload }) => active && payload?.length ? <TipBox title={String(payload[0].payload.name)} rows={[{ label: def.label, value: def.fmt(payload[0].payload.v) }, ...(avg != null ? [{ label: "Campaign average", value: def.fmt(avg) }] : [])]} /> : null} />
            {avg != null && m !== "spend" && <ReferenceLine x={avg} stroke={C.ink} strokeDasharray="4 3" />}
            <Bar dataKey="v" radius={[0, 3, 3, 0]} isAnimationActive={false} label={{ position: "right", fontSize: 11, fontFamily: "IBM Plex Mono", fill: C.ink, formatter: (v: unknown) => def.fmt(Number(v)) }}>
              {data.map((d) => <Cell key={d.id} fill={showFlags && d.id === best ? C.s2 : showFlags && d.id === worst ? C.coral : "#9a9b91"} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ campaign detail trend
export function CampaignTrendChart({ data }: { data: TrendPoint[] }) {
  const [mode, setMode] = useState<"funnel" | "spend">("funnel");
  const rows = data.filter((p) => p.day >= (data.find((x) => x.clicks || x.spend || x.registrants)?.day ?? ""));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}><TabsList><TabsTrigger value="funnel">Clicks vs registrants</TabsTrigger><TabsTrigger value="spend">Spend</TabsTrigger></TabsList></Tabs>
        {mode === "funnel" ? <Legend items={[{ label: "Registration starts (events)", color: C.s1 }, { label: "Attributed registrants (people)", color: C.s2 }]} /> : <Legend items={[{ label: "Daily net spend", color: C.ink, box: true }]} />}
      </div>
      <div className="h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          {mode === "funnel" ? (
            <LineChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="day" {...axis} tickFormatter={shortDay} minTickGap={36} />
              <YAxis {...axis} width={36} />
              <Tooltip content={({ active, payload, label }) => active && payload?.length ? <TipBox title={fmtDate(String(label), "long")} rows={[{ label: "Clicks (events)", value: fmtInt(payload[0].payload.clicks) }, { label: "Registration starts", value: fmtInt(payload[0].payload.starts), color: C.s1 }, { label: "Registrants", value: fmtInt(payload[0].payload.registrants), color: C.s2 }]} /> : null} />
              <Line dataKey="starts" stroke={C.s1} strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line dataKey="registrants" stroke={C.s2} strokeWidth={2} dot={false} isAnimationActive={false} />
            </LineChart>
          ) : (
            <BarChart data={rows} margin={{ top: 6, right: 8, bottom: 0, left: 0 }} barCategoryGap={1}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="day" {...axis} tickFormatter={shortDay} minTickGap={36} />
              <YAxis {...axis} width={48} tickFormatter={(v) => fmtInr(v, { compact: true })} />
              <ReferenceLine y={0} stroke={C.ref} />
              <Tooltip content={({ active, payload, label }) => active && payload?.length ? <TipBox title={fmtDate(String(label), "long")} rows={[{ label: "Net spend", value: fmtInr(payload[0].payload.spend) }]} /> : null} />
              <Bar dataKey="spend" isAnimationActive={false}>{rows.map((r) => <Cell key={r.day} fill={r.spend < 0 ? C.coral : C.ink} />)}</Bar>
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ forecast bars
export function ForecastBars({ rows }: { rows: { label: string; value: number; kind: "observed" | "projection"; cap?: number | null }[] }) {
  const cap = rows.find((r) => r.cap)?.cap ?? null;
  return (
    <div className="h-[190px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 18, right: 8, bottom: 0, left: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis dataKey="label" {...axis} tick={{ fill: C.ink, fontSize: 11.5 }} />
          <YAxis {...axis} width={44} tickFormatter={(v) => fmtInt(v)} />
          <Tooltip cursor={{ fill: "rgba(26,27,24,.05)" }} content={({ active, payload }) => active && payload?.length ? <TipBox title={String(payload[0].payload.label)} rows={[{ label: payload[0].payload.kind === "observed" ? "Observed" : "Projected", value: fmtInt(payload[0].payload.value) }]} /> : null} />
          {cap && <ReferenceLine y={cap} stroke={C.coral} strokeDasharray="4 3" label={{ value: `capacity ${fmtInt(cap)}`, position: "insideTopRight", fontSize: 10.5, fill: C.coral, fontFamily: "IBM Plex Mono" }} />}
          <Bar dataKey="value" radius={[3, 3, 0, 0]} isAnimationActive={false} label={{ position: "top", fontSize: 11, fontFamily: "IBM Plex Mono", fill: C.ink, formatter: (v: unknown) => fmtInt(Number(v)) }}>
            {rows.map((r) => <Cell key={r.label} fill={r.kind === "observed" ? "#9a9b91" : r.label.toLowerCase().includes("stretch") ? C.s2 : C.s1} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
