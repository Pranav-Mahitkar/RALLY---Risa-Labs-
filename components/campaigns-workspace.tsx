"use client";

import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import type { CampaignMetrics } from "@/lib/analytics/metrics";
import { CampaignTable } from "@/components/campaign-table";
import { Button } from "@/components/ui";
import { fmtInr, fmtInt, fmtPct } from "@/lib/format";
import { cn } from "@/lib/cn";

type Row = { label: string; get: (c: CampaignMetrics) => number | null; fmt: (v: number | null) => string; better?: "low" | "high"; kind: "anon" | "people" | "money" | "rate" };
const ROWS: Row[] = [
  { label: "Net spend", get: (c) => c.spend, fmt: (v) => fmtInr(v), kind: "money" },
  { label: "Budget allocation", get: (c) => c.budget_inr, fmt: (v) => fmtInr(v), kind: "money" },
  { label: "Clicks (events)", get: (c) => c.clicks, fmt: fmtInt, kind: "anon" },
  { label: "Registration starts (events)", get: (c) => c.registration_starts, fmt: fmtInt, kind: "anon" },
  { label: "Click → start (events)", get: (c) => c.click_to_start, fmt: (v) => fmtPct(v), better: "high", kind: "rate" },
  { label: "Identified (first touch)", get: (c) => c.identified, fmt: fmtInt, better: "high", kind: "people" },
  { label: "Registrants", get: (c) => c.registrants, fmt: fmtInt, better: "high", kind: "people" },
  { label: "Identified starter → registrant", get: (c) => c.starter_to_registrant, fmt: (v) => fmtPct(v), better: "high", kind: "rate" },
  { label: "Verified attendees", get: (c) => c.attendees, fmt: fmtInt, better: "high", kind: "people" },
  { label: "Registration → attendance", get: (c) => c.registration_to_attendance, fmt: (v) => fmtPct(v), better: "high", kind: "rate" },
  { label: "Cost per registration", get: (c) => c.cost_per_registration, fmt: (v) => fmtInr(v), better: "low", kind: "money" },
  { label: "Cost per verified attendee", get: (c) => c.cost_per_attendee, fmt: (v) => fmtInr(v), better: "low", kind: "money" },
];

export function CampaignsWorkspace({ rows }: { rows: CampaignMetrics[] }) {
  const [sel, setSel] = useState<string[]>([]);
  const chosen = rows.filter((r) => sel.includes(r.campaign_id));
  return (
    <>
      {chosen.length >= 2 && (
        <section className="panel" aria-label="Campaign comparison">
          <div className="panel-head">
            <h2 className="panel-title">Comparing {chosen.length} campaigns</h2>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" asChild><Link href={`/analyst?q=${encodeURIComponent(`Compare ${chosen.map((c) => c.campaign_name).join(" and ")}. Which should get more budget and why?`)}`}>Ask the analyst</Link></Button>
              <Button size="sm" variant="ghost" onClick={() => setSel([])}><X className="h-3.5 w-3.5" /> Clear</Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-[12.5px]">
              <thead><tr className="border-b border-rule-2"><th className="px-4 py-2 text-left meta font-normal">Metric</th>{chosen.map((c) => <th key={c.campaign_id} className="px-3 py-2 text-right text-[13px] font-semibold"><Link href={`/campaigns/${c.campaign_id}`} className="hover:underline">{c.campaign_name}</Link></th>)}</tr></thead>
              <tbody>
                {ROWS.map((r) => {
                  const vals = chosen.map(r.get).filter((v): v is number => v != null);
                  const best = r.better && vals.length > 1 ? (r.better === "low" ? Math.min(...vals) : Math.max(...vals)) : null;
                  return (
                    <tr key={r.label} className="border-b border-rule">
                      <td className="px-4 py-2 text-ink-2">{r.label}</td>
                      {chosen.map((c) => { const v = r.get(c); return <td key={c.campaign_id} className="mono px-3 py-2 text-right"><span className={cn(v != null && v === best && "rounded-xs bg-lime px-1")}>{r.fmt(v)}</span></td>; })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="px-4 py-2.5 text-[11.5px] text-ink-3">The best value in each row is highlighted. People counts are attributed by recorded source, so differences show association, not causal lift.</p>
        </section>
      )}
      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">All campaigns</h2>
          <span className="meta">{sel.length === 0 ? "tick two or more campaigns to compare" : sel.length === 1 ? "pick one more to compare" : `${sel.length} selected`}</span>
        </div>
        <CampaignTable rows={rows} selectable selected={sel} onSelect={setSel} />
      </section>
    </>
  );
}
