import { Suspense } from "react";
import { getAppContext } from "@/lib/server/context";
import { getOptions } from "@/lib/server/options";
import { listTasks } from "@/lib/repo";
import { PageHeader } from "@/components/page-header";
import { TasksWorkspace } from "@/components/tasks-workspace";

export const metadata = { title: "Tasks" };

export default async function TasksPage() {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const [tasks, options] = await Promise.all([listTasks(), getOptions()]);
  const open = tasks.filter((t) => t.status !== "completed");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Tasks" sub="Turn insights and experiments into owned, dated work. Deadlines use today's real date; the historical snapshot doesn't affect tasks."
        stats={[["Open", String(open.length)], ["Overdue", String(open.filter((t) => t.due_date && t.due_date < ctx.today).length)], ["Blocked", String(tasks.filter((t) => t.status === "blocked").length)], ["Completed", String(tasks.filter((t) => t.status === "completed").length)], ["Created by AI analyst", String(tasks.filter((t) => t.created_by === "ai").length)]]} />
      <Suspense><TasksWorkspace tasks={[...tasks]} options={options} today={ctx.today} /></Suspense>
    </div>
  );
}
