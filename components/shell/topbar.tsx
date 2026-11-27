"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Bell, CalendarClock, ChevronLeft, ChevronRight, Settings, AlertTriangle, Sparkles, CircleUser, History } from "lucide-react";
import { setSnapshot } from "@/app/actions";
import { Button, Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger, Input, Popover, PopoverContent, PopoverTrigger } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/cn";

export type Notice = { id: string; tone: "risk" | "action" | "info"; title: string; meta: string; href?: string };

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function Topbar(props: {
  asOf: string; historyStart: string; historyEnd: string; eventStart: string; eventEnd: string; eventName: string; today: string;
  workspace: string; presenter: string; notices: Notice[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState(props.asOf);
  const apply = (d: string | null) => start(async () => { await setSnapshot(d); setDraft(d ?? props.historyEnd); router.refresh(); });
  const beyond = props.asOf > props.historyEnd;
  const phase = props.asOf < props.eventStart ? "pre-event" : props.asOf <= props.eventEnd ? "event days" : "post-event";
  const presets = [
    { label: "First campaigns live", d: "2025-01-25" },
    { label: "Revised plan", d: "2025-03-15" },
    { label: "Week before event", d: addDays(props.eventStart, -7) },
    { label: "Event day 1", d: props.eventStart },
    { label: "Event close", d: props.eventEnd },
    { label: "Dataset end", d: props.historyEnd },
  ];
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/80">
      <div className="flex h-14 items-center gap-3 px-4 pl-14 lg:pl-6">
        <div className="hidden min-w-0 flex-col leading-tight md:flex">
          <span className="text-[13.5px] font-semibold">{props.eventName}</span>
          <span className="meta truncate">{props.workspace}</span>
        </div>

        {/* Historical simulation indicator + global snapshot selector */}
        <div className="mx-auto flex items-center gap-0 rounded-sm border border-ink bg-paper">
          <span className="tape mono inline-flex h-8 items-center gap-1.5 px-2 text-[11px] font-medium sm:px-2.5" title="All figures are reconstructed from a synthetic historical dataset at the selected date.">
            <History className="h-3.5 w-3.5" /><span className="hidden sm:inline">Historical simulation</span><span className="sm:hidden">Sim</span>
          </span>
          <button className="flex h-8 w-7 items-center justify-center text-ink-2 hover:bg-sunk disabled:opacity-30" onClick={() => apply(addDays(props.asOf, -1))} disabled={pending || props.asOf <= props.historyStart} aria-label="Previous day"><ChevronLeft className="h-4 w-4" /></button>
          <Popover>
            <PopoverTrigger asChild>
              <button className={cn("flex h-8 items-center gap-2 px-2 text-[13px] hover:bg-sunk", pending && "opacity-60")} aria-label="Change snapshot date">
                <CalendarClock className="hidden h-3.5 w-3.5 text-ink-3 sm:block" />
                <span className="mono whitespace-nowrap font-medium"><span className="hidden sm:inline">as of </span>{fmtDate(props.asOf, "long")}</span>
                <span className="meta hidden lg:inline">end of day IST · {phase}</span>
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-[320px] p-3" align="center">
              <div className="text-[13px] font-semibold">Snapshot date</div>
              <p className="mt-0.5 text-[12px] text-ink-3">Every page uses only records available by the end of this day (Asia/Kolkata). Later registrations, cancellations and check-ins are hidden.</p>
              <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); apply(draft); }}>
                <Input type="date" value={draft} min={props.historyStart} max={props.today} onChange={(e) => setDraft(e.target.value)} className="mono" />
                <Button type="submit" variant="primary" loading={pending}>Apply</Button>
              </form>
              <div className="mt-3 grid grid-cols-2 gap-1">
                {presets.map((p) => (
                  <button key={p.label} onClick={() => apply(p.d)} className={cn("rounded-xs border px-2 py-1.5 text-left text-[12px] hover:border-ink", p.d === props.asOf ? "border-ink bg-sunk" : "border-rule")}>
                    <div className="font-medium">{p.label}</div><div className="meta">{fmtDate(p.d, "long")}</div>
                  </button>
                ))}
              </div>
              <div className="meta mt-3">Coverage {fmtDate(props.historyStart, "long")} – {fmtDate(props.historyEnd, "long")}. Dates after that only include records added in the app.</div>
            </PopoverContent>
          </Popover>
          <button className="flex h-8 w-7 items-center justify-center text-ink-2 hover:bg-sunk disabled:opacity-30" onClick={() => apply(addDays(props.asOf, 1))} disabled={pending || props.asOf >= props.today} aria-label="Next day"><ChevronRight className="h-4 w-4" /></button>
        </div>
        {beyond && <span className="hidden text-[11.5px] text-coral-ink xl:inline">Past dataset end — app-entered records only</span>}

        <div className="ml-auto flex items-center gap-1">
          <Notifications notices={props.notices} />
          <Button asChild variant="ghost" size="icon" aria-label="Settings"><Link href="/settings"><Settings className="h-4 w-4" /></Link></Button>
          <Dropdown>
            <DropdownTrigger asChild>
              <button className="flex items-center gap-2 rounded-sm px-1.5 py-1 hover:bg-sunk" aria-label="Profile">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-[11px] font-semibold text-lime">{initials(props.presenter || "Growth Lead")}</span>
                <span className="hidden text-[12.5px] font-medium xl:inline">{props.presenter || "Growth lead"}</span>
              </button>
            </DropdownTrigger>
            <DropdownContent>
              <div className="px-2 py-1.5">
                <div className="text-[13px] font-semibold">{props.presenter || "Name not set"}</div>
                <div className="meta">Growth lead · {props.workspace}</div>
              </div>
              <DropdownSeparator />
              <DropdownItem asChild><Link href="/settings"><CircleUser className="h-4 w-4" /> Edit profile & workspace</Link></DropdownItem>
              <DropdownItem asChild><Link href="/strategy"><Sparkles className="h-4 w-4" /> Name on strategy brief</Link></DropdownItem>
              <DropdownItem onSelect={() => apply(null)}><History className="h-4 w-4" /> Reset snapshot to dataset end</DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </div>
    </header>
  );
}

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

function Notifications({ notices }: { notices: Notice[] }) {
  const risky = notices.filter((n) => n.tone !== "info").length;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className="relative flex h-8 w-8 items-center justify-center rounded-sm text-ink-2 hover:bg-sunk hover:text-ink" aria-label={`Notifications (${notices.length})`}>
          <Bell className="h-4 w-4" />
          {risky > 0 && <span className="absolute right-1 top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-coral px-0.5 text-[9px] font-semibold text-white">{risky}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[360px] p-0">
        <div className="flex items-center justify-between border-b border-rule px-3 py-2">
          <span className="text-[13px] font-semibold">Notifications</span><span className="meta">{notices.length} items</span>
        </div>
        <ul className="max-h-[420px] overflow-y-auto">
          {notices.length === 0 && <li className="px-3 py-4 text-[12.5px] text-ink-3">Nothing needs your attention.</li>}
          {notices.map((n) => {
            const body = (
              <div className="flex gap-2.5 px-3 py-2.5">
                {n.tone === "risk" ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-coral" /> : n.tone === "action" ? <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-deep" /> : <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-3" />}
                <div className="min-w-0"><div className="text-[12.5px] leading-snug">{n.title}</div><div className="meta mt-0.5">{n.meta}</div></div>
              </div>
            );
            return <li key={n.id} className="border-b border-rule last:border-0 hover:bg-sunk/60">{n.href ? <Link href={n.href}>{body}</Link> : body}</li>;
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
