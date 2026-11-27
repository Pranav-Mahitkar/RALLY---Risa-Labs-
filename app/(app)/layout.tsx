import { getAppContext } from "@/lib/server/context";
import { getSql } from "@/lib/db";
import { Sidebar } from "@/components/shell/sidebar";
import { Topbar, type Notice } from "@/components/shell/topbar";
import { SetupScreen } from "@/components/setup-screen";
import { fmtDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getAppContext();
  if (!ctx.ok) return <SetupScreen reason={ctx.reason} detail={ctx.detail} />;
  const sql = getSql();
  const [counts] = await sql<{ open: number; overdue: number; pending: number }[]>`
    select (select count(*) from tasks where status <> 'completed')::int as open,
      (select count(*) from tasks where status <> 'completed' and due_date < ${ctx.today}::date)::int as overdue,
      (select count(*) from ai_pending_actions where status = 'proposed')::int as pending`;
  const overdue = await sql<{ id: string; title: string; due_date: string }[]>`
    select id, title, due_date::text from tasks where status <> 'completed' and due_date <= (${ctx.today}::date + 3) order by due_date limit 6`;
  const pending = await sql<{ id: string; summary: string; conversation_id: string | null; created_at: string }[]>`
    select id, summary, conversation_id, created_at::text from ai_pending_actions where status = 'proposed' order by created_at desc limit 4`;
  const activity = await sql<{ id: number; summary: string; actor: string; occurred_at: string }[]>`
    select id, summary, actor, occurred_at::text from activity_log order by occurred_at desc, id desc limit 6`;
  const notices: Notice[] = [
    ...overdue.map((t) => ({ id: `t-${t.id}`, tone: (t.due_date < ctx.today ? "risk" : "info") as Notice["tone"], title: `${t.due_date < ctx.today ? "Overdue" : "Due soon"}: ${t.title}`, meta: `due ${fmtDate(t.due_date, "long")}`, href: "/tasks?view=deadline" })),
    ...pending.map((p) => ({ id: `a-${p.id}`, tone: "action" as const, title: `AI proposal awaiting confirmation — ${p.summary}`, meta: new Date(p.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), href: p.conversation_id ? `/analyst?c=${p.conversation_id}` : "/analyst" })),
    ...activity.map((a) => ({ id: `l-${a.id}`, tone: "info" as const, title: a.summary, meta: `${a.actor} · ${new Date(a.occurred_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}` })),
  ];
  return (
    <div className="flex min-h-screen">
      <Sidebar counts={{ openTasks: counts.open, overdue: counts.overdue, pendingActions: counts.pending }} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar asOf={ctx.asOf} historyStart={ctx.meta.history_start} historyEnd={ctx.meta.history_end} eventStart={ctx.meta.event_start_date} eventEnd={ctx.meta.event_end_date}
          eventName={ctx.meta.event_name} today={ctx.today} workspace={ctx.workspace} presenter={ctx.presenter} notices={notices} />
        <main className="mx-auto w-full max-w-[1480px] flex-1 px-4 pb-16 pt-5 lg:px-6">{children}</main>
      </div>
    </div>
  );
}
