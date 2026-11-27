"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, Megaphone, FlaskConical, ListChecks, Sparkles, Database, Presentation, Menu, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutGrid },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/experiments", label: "Experiments", icon: FlaskConical },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/analyst", label: "AI Growth Analyst", icon: Sparkles },
  { href: "/data", label: "Data & Assumptions", icon: Database },
  { href: "/strategy", label: "Strategy Brief", icon: Presentation },
];

export function Sidebar({ counts }: { counts: { openTasks: number; overdue: number; pendingActions: number } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const nav = (
    <nav className="flex flex-col gap-0.5 px-2" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} onClick={() => setOpen(false)}
          className={cn("group flex h-9 items-center gap-2.5 rounded-sm px-2.5 text-[13.5px] font-medium transition-colors",
            active(href) ? "bg-ink text-paper" : "text-ink-2 hover:bg-sunk hover:text-ink")}>
          <Icon className={cn("h-4 w-4 shrink-0", active(href) ? "text-lime" : "text-ink-3 group-hover:text-ink")} strokeWidth={1.8} />
          <span className="flex-1 truncate">{label}</span>
          {href === "/tasks" && counts.openTasks > 0 && (
            <span className={cn("mono text-[10.5px]", counts.overdue ? "rounded-xs bg-coral px-1 text-white" : active(href) ? "text-paper/70" : "text-ink-3")}>
              {counts.overdue ? `${counts.overdue} late` : counts.openTasks}
            </span>
          )}
          {href === "/analyst" && counts.pendingActions > 0 && <span className="h-1.5 w-1.5 rounded-full bg-coral" title={`${counts.pendingActions} proposal(s) awaiting confirmation`} />}
        </Link>
      ))}
    </nav>
  );
  return (
    <>
      <button className="fixed left-3 top-3 z-40 rounded-sm border border-rule-2 bg-paper p-1.5 lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu className="h-4 w-4" /></button>
      <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col border-r border-rule bg-canvas lg:flex">
        <Brand />
        {nav}
        <SidebarFoot />
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[260px] flex-col border-r border-rule bg-canvas">
            <button className="absolute right-2 top-3 p-1.5" onClick={() => setOpen(false)} aria-label="Close navigation"><X className="h-4 w-4" /></button>
            <Brand />
            {nav}
            <SidebarFoot />
          </aside>
        </div>
      )}
    </>
  );
}

function Brand() {
  return (
    <Link href="/" className="mx-4 mb-5 mt-5 block">
      <div className="flex items-end gap-2">
        <span className="display text-[34px] leading-none tracking-tight">RALLY</span>
        <span className="mb-[5px] h-2.5 w-2.5 rounded-[2px] bg-lime ring-1 ring-ink/20" aria-hidden />
      </div>
      <div className="mt-1 text-[12px] leading-tight text-ink-3">The Growth Command Center for CampusFest</div>
    </Link>
  );
}

function SidebarFoot() {
  return (
    <div className="mt-auto border-t border-rule px-4 py-3">
      <div className="text-[12px] font-medium text-ink-2">Turn attention into attendance.</div>
      <div className="meta mt-1">Source: Attendee Dataset (synthetic)</div>
    </div>
  );
}
