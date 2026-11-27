"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import type { CampaignMetrics } from "@/lib/analytics/metrics";
import { fmtInr, fmtInt, fmtPct } from "@/lib/format";
import { Badge, Input, Select, Tip } from "@/components/ui";
import { cn } from "@/lib/cn";

type Col = { key: keyof CampaignMetrics; label: string; group: "anon" | "people" | "money" | "rate"; fmt: (v: number | null) => string; tip?: string; hideSm?: boolean };
const COLS: Col[] = [
  { key: "impressions", label: "Impr.", group: "anon", fmt: fmtInt, tip: "Impression events (anonymous)", hideSm: true },
  { key: "clicks", label: "Clicks", group: "anon", fmt: fmtInt, tip: "Click events (anonymous)" },
  { key: "sessions", label: "Sessions", group: "anon", fmt: fmtInt, tip: "Landing-page sessions (anonymous, includes repeats)", hideSm: true },
  { key: "registration_starts", label: "Reg. starts", group: "anon", fmt: fmtInt, tip: "Form-start events (anonymous) — not registrations" },
  { key: "identified", label: "Identified", group: "people", fmt: fmtInt, tip: "Distinct external people whose first touch was this campaign" },
  { key: "registrants", label: "Registrants", group: "people", fmt: fmtInt, tip: "Distinct external registrants with this campaign as recorded source" },
  { key: "attendees", label: "Verified", group: "people", fmt: fmtInt, tip: "Distinct verified external attendees with this campaign recorded on the check-in" },
  { key: "spend", label: "Spend", group: "money", fmt: (v) => fmtInr(v), tip: "Net posted spend incl. credits" },
  { key: "cost_per_registration", label: "₹ / reg.", group: "money", fmt: (v) => fmtInr(v), tip: "Spend ÷ attributed registrants" },
  { key: "cost_per_attendee", label: "₹ / verified", group: "money", fmt: (v) => fmtInr(v), tip: "Spend ÷ attributed verified attendees" },
  { key: "registration_to_attendance", label: "Reg → att.", group: "rate", fmt: (v) => fmtPct(v), tip: "Attributed verified attendees ÷ attributed registrants" },
];

export function CampaignTable({ rows, compact, selectable, selected, onSelect }: { rows: CampaignMetrics[]; compact?: boolean; selectable?: boolean; selected?: string[]; onSelect?: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState<{ key: keyof CampaignMetrics; dir: "asc" | "desc" }>({ key: "spend", dir: "desc" });
  const channels = [...new Set(rows.map((r) => r.channel))].sort();
  const filtered = useMemo(() => {
    const out = rows.filter((r) => (!q || `${r.campaign_name} ${r.owner_name ?? ""} ${r.channel}`.toLowerCase().includes(q.toLowerCase())) && (!channel || r.channel === channel) && (!status || r.status === status));
    return out.sort((a, b) => {
      const av = a[sort.key], bv = b[sort.key];
      if (av == null && bv == null) return 0; if (av == null) return 1; if (bv == null) return -1;
      const c = typeof av === "string" ? String(av).localeCompare(String(bv)) : (av as number) - (bv as number);
      return sort.dir === "asc" ? c : -c;
    });
  }, [rows, q, channel, status, sort]);
  const totals = useMemo(() => {
    const s = (k: keyof CampaignMetrics) => filtered.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const spend = s("spend"), reg = s("registrants"), att = s("attendees");
    return { impressions: s("impressions"), clicks: s("clicks"), sessions: s("sessions"), registration_starts: s("registration_starts"), identified: s("identified"), registrants: reg, attendees: att, spend, cost_per_registration: reg ? spend / reg : null, cost_per_attendee: att ? spend / att : null, registration_to_attendance: reg ? att / reg : null } as Record<string, number | null>;
  }, [filtered]);
  const best = (k: keyof CampaignMetrics, lower: boolean) => {
    const v = filtered.map((r) => r[k] as number | null).filter((x): x is number => x != null);
    return v.length > 1 ? (lower ? Math.min(...v) : Math.max(...v)) : null;
  };
  const bestCpa = best("cost_per_attendee", true), worstCpa = best("cost_per_attendee", false);
  const toggle = (key: keyof CampaignMetrics) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }));
  const cols = compact ? COLS.filter((c) => !c.hideSm) : COLS;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2.5">
        <div className="relative min-w-[200px] flex-1 sm:max-w-[280px]">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search campaign, owner or channel" className="pl-7" aria-label="Search campaigns" />
        </div>
        <Select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-auto" aria-label="Filter by channel"><option value="">All channels</option>{channels.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}</Select>
        <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto" aria-label="Filter by status"><option value="">Any status</option>{["draft", "active", "paused", "completed", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
        <span className="meta ml-auto">{filtered.length} of {rows.length} campaigns</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1080px] text-[12.5px]">
          <thead>
            <tr className="text-left">
              {selectable && <th className="w-8 px-3" />}
              <th className="px-4 pb-1 pt-3 align-bottom" colSpan={1}><SortBtn label="Campaign" active={sort.key === "campaign_name"} dir={sort.dir} onClick={() => toggle("campaign_name")} /></th>
              <th className="px-2 pb-1 pt-3 align-bottom"><span className="meta">Owner</span></th>
              {cols.map((c, i) => (
                <th key={c.key} className={cn("px-2 pb-1 pt-3 text-right align-bottom", i > 0 && cols[i - 1].group !== c.group && "border-l border-rule")}>
                  <Tip content={c.tip}><span><SortBtn label={c.label} active={sort.key === c.key} dir={sort.dir} onClick={() => toggle(c.key)} right /></span></Tip>
                </th>
              ))}
            </tr>
            <tr className="border-b border-rule-2">
              {selectable && <th />}
              <th colSpan={2} />
              {cols.map((c, i) => {
                const first = i === 0 || cols[i - 1].group !== c.group;
                return <th key={c.key} className={cn("px-2 pb-1.5 text-right", first && i > 0 && "border-l border-rule")}>{first && <span className="mono text-[10px] font-normal text-ink-3">{{ anon: "anonymous events", people: "attributed people", money: "INR", rate: "people rate" }[c.group]}</span>}</th>;
              })}
            </tr>
          </thead>
          <tbody>
            {filtered.map((r) => (
              <tr key={r.campaign_id} className="border-b border-rule hover:bg-sunk/40">
                {selectable && <td className="px-3"><input type="checkbox" aria-label={`Select ${r.campaign_name}`} checked={selected?.includes(r.campaign_id) ?? false} onChange={(e) => onSelect?.(e.target.checked ? [...(selected ?? []), r.campaign_id] : (selected ?? []).filter((x) => x !== r.campaign_id))} /></td>}
                <td className="px-4 py-2.5">
                  <Link href={`/campaigns/${r.campaign_id}`} className="font-semibold hover:underline">{r.campaign_name}</Link>
                  <div className="mt-0.5 flex items-center gap-1.5"><span className="meta">{r.campaign_id} · {r.channel.replace(/_/g, " ")}</span>{r.status !== "active" && <Badge tone={r.status === "paused" ? "amber" : "neutral"}>{r.status}</Badge>}{r.origin === "app" && <Badge tone="outline">app</Badge>}</div>
                </td>
                <td className="px-2 py-2.5 text-ink-2">{r.owner_name ?? "—"}</td>
                {cols.map((c, i) => {
                  const v = r[c.key] as number | null;
                  const flag = c.key === "cost_per_attendee" && v != null ? (v === bestCpa ? "best" : v === worstCpa ? "worst" : null) : null;
                  return (
                    <td key={c.key} className={cn("mono px-2 py-2.5 text-right", i > 0 && cols[i - 1].group !== c.group && "border-l border-rule", c.group === "anon" && "text-ink-2")}>
                      <span className={cn(flag === "best" && "rounded-xs bg-lime px-1 text-ink", flag === "worst" && "rounded-xs bg-coral-wash px-1 text-coral-ink")}>{c.fmt(v)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={cols.length + 3} className="px-4 py-6 text-center text-ink-3">No campaigns match these filters.</td></tr>}
          </tbody>
          <tfoot>
            <tr className="border-t border-rule-2 bg-canvas/50 font-medium">
              {selectable && <td />}
              <td className="px-4 py-2.5" colSpan={2}>Total of listed <span className="meta font-normal">(people sums are attributed, walk-ins excluded)</span></td>
              {cols.map((c, i) => <td key={c.key} className={cn("mono px-2 py-2.5 text-right", i > 0 && cols[i - 1].group !== c.group && "border-l border-rule")}>{c.fmt(totals[c.key as string] ?? null)}</td>)}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
function SortBtn({ label, active, dir, onClick, right }: { label: string; active: boolean; dir: "asc" | "desc"; onClick: () => void; right?: boolean }) {
  return (
    <button onClick={onClick} className={cn("inline-flex items-center gap-0.5 text-[11.5px] font-medium hover:text-ink", active ? "text-ink" : "text-ink-3", right && "flex-row-reverse")}>
      {label}{active ? (dir === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />) : <span className="w-3" />}
    </button>
  );
}
