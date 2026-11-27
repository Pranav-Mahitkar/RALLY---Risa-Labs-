"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronDown, CircleCheck, Info, Plus, TrendingUp } from "lucide-react";
import type { Insight } from "@/lib/analytics/insights";
import { Button } from "@/components/ui";
import { TaskDialog, type Options } from "@/components/task-dialog";
import { cn } from "@/lib/cn";

const ICON = { critical: AlertTriangle, warning: AlertTriangle, positive: TrendingUp, info: Info } as const;
const TONE = { critical: "text-coral", warning: "text-amber", positive: "text-lime-deep", info: "text-ink-3" } as const;
const addDays = (n: number) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);

export function AttentionList({ insights, options, limit }: { insights: Insight[]; options: Options; limit?: number }) {
  const [openId, setOpenId] = useState<string | null>(insights[0]?.id ?? null);
  const [all, setAll] = useState(false);
  const list = all || !limit ? insights : insights.slice(0, limit);
  if (!insights.length) return <div className="flex items-center gap-2 p-4 text-[13px] text-ink-2"><CircleCheck className="h-4 w-4 text-lime-deep" /> Nothing stands out at this snapshot.</div>;
  return (
    <div>
      <ul className="divide-y divide-rule">
        {list.map((i) => {
          const Icon = ICON[i.severity];
          const open = openId === i.id;
          return (
            <li key={i.id}>
              <button className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-sunk/50" onClick={() => setOpenId(open ? null : i.id)} aria-expanded={open}>
                <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", TONE[i.severity])} strokeWidth={2} />
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold leading-snug">{i.title}</div>
                  <div className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{i.summary}</div>
                </div>
                <ChevronDown className={cn("mt-1 h-3.5 w-3.5 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
              </button>
              {open && (
                <div className="px-4 pb-4 pl-[42px]">
                  <dl className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-sm border border-rule bg-canvas/60 p-2.5 sm:grid-cols-2">
                    {i.evidence.map((e) => (
                      <div key={e.label} className="flex items-baseline justify-between gap-2 text-[12px]"><dt className="text-ink-3">{e.label}</dt><dd className="mono text-right font-medium">{e.value}</dd></div>
                    ))}
                  </dl>
                  <dl className="mt-2.5 grid gap-1.5 text-[12.5px]">
                    <Row k="Why" v={i.why} />
                    {i.expected !== "—" && <Row k="Expected" v={i.expected} />}
                    <Row k="Risk" v={i.risk} />
                    <Row k="Next" v={i.next_action} strong />
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {i.task && (
                      <TaskDialog options={options} title="Create task from insight"
                        initial={{ title: i.task.title, description: `${i.task.description}\n\nEvidence:\n${i.evidence.map((e) => `• ${e.label}: ${e.value}`).join("\n")}`, owner_id: i.task.owner_id ?? "", priority: i.task.priority, campaign_id: i.task.campaign_id ?? "", experiment_id: i.task.experiment_id ?? "", due_date: addDays(i.task.priority === "urgent" ? 2 : i.task.priority === "high" ? 5 : 10) }}
                        trigger={<Button size="sm" variant="primary"><Plus className="h-3.5 w-3.5" /> Create task</Button>} />
                    )}
                    {i.campaign_id && <Button size="sm" variant="outline" asChild><Link href={`/campaigns/${i.campaign_id}`}>Open campaign</Link></Button>}
                    <Button size="sm" variant="ghost" asChild><Link href={`/analyst?q=${encodeURIComponent(`Explain this insight and what we should do: "${i.title}"`)}`}>Ask the analyst</Link></Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {limit && insights.length > limit && (
        <button onClick={() => setAll(!all)} className="w-full border-t border-rule px-4 py-2 text-left text-[12.5px] font-medium text-ink-2 hover:bg-sunk/50">{all ? "Show fewer" : `Show all ${insights.length}`}</button>
      )}
    </div>
  );
}
function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className="grid grid-cols-[64px_1fr] gap-2"><dt className="meta pt-[2px]">{k}</dt><dd className={cn("leading-snug", strong ? "font-medium text-ink" : "text-ink-2")}>{v}</dd></div>;
}
