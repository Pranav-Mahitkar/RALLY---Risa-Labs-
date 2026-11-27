"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Columns3, List, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import type { TaskRow } from "@/lib/repo";
import { Badge, Button, Input, Select, Tabs, TabsList, TabsTrigger } from "@/components/ui";
import { TaskDialog, type Options } from "@/components/task-dialog";
import { STATUS_LABEL, PRIORITY_LABEL } from "@/lib/labels";
import { TASK_STATUSES } from "@/lib/schemas";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/cn";

const PRI_TONE = { urgent: "coral", high: "amber", medium: "neutral", low: "outline" } as const;
const PRI_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 } as Record<string, number>;

export function TasksWorkspace({ tasks, options, today }: { tasks: TaskRow[]; options: Options; today: string }) {
  const router = useRouter();
  const sp = useSearchParams();
  const [view, setView] = useState(sp.get("view") ?? "board");
  const [q, setQ] = useState("");
  const [owner, setOwner] = useState("");
  const [campaign, setCampaign] = useState("");
  const [experiment, setExperiment] = useState(sp.get("experiment") ?? "");
  const [priority, setPriority] = useState("");
  const [local, setLocal] = useState<Record<string, string>>({});
  const [, start] = useTransition();
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const list = useMemo(() => tasks.map((t) => (local[t.id] ? { ...t, status: local[t.id] } : t)).filter((t) =>
    (!q || `${t.title} ${t.description ?? ""}`.toLowerCase().includes(q.toLowerCase())) && (!owner || (owner === "none" ? !t.owner_id : t.owner_id === owner)) &&
    (!campaign || t.campaign_id === campaign) && (!experiment || t.experiment_id === experiment) && (!priority || t.priority === priority)), [tasks, local, q, owner, campaign, experiment, priority]);

  const isOverdue = (t: TaskRow) => !!t.due_date && t.due_date < today && t.status !== "completed";
  const overdueCount = list.filter(isOverdue).length;
  const soon = list.filter((t) => t.status !== "completed" && t.due_date && t.due_date >= today && t.due_date <= addDays(today, 7)).length;

  const move = async (id: string, status: string) => {
    setLocal((l) => ({ ...l, [id]: status }));
    const r = await fetch(`/api/tasks/${id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
    if (!r.ok) { alert((await r.json()).error); setLocal((l) => { const n = { ...l }; delete n[id]; return n; }); return; }
    start(() => router.refresh());
  };
  const remove = async (t: TaskRow) => { if (!confirm(`Delete “${t.title}”?`)) return; await fetch(`/api/tasks/${t.id}`, { method: "DELETE" }); router.refresh(); };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={view} onValueChange={setView}>
          <TabsList>
            <TabsTrigger value="board"><Columns3 className="h-3.5 w-3.5" /> Board</TabsTrigger>
            <TabsTrigger value="list"><List className="h-3.5 w-3.5" /> List</TabsTrigger>
            <TabsTrigger value="deadline"><CalendarDays className="h-3.5 w-3.5" /> Deadlines</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks" className="w-[200px]" aria-label="Search tasks" />
        <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-auto" aria-label="Owner"><option value="">Any owner</option><option value="none">Unassigned</option>{options.team.map((t) => <option key={t.owner_id} value={t.owner_id}>{t.owner_name}</option>)}</Select>
        <Select value={campaign} onChange={(e) => setCampaign(e.target.value)} className="w-auto" aria-label="Campaign"><option value="">Any campaign</option>{options.campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</Select>
        <Select value={experiment} onChange={(e) => setExperiment(e.target.value)} className="w-auto max-w-[220px]" aria-label="Experiment"><option value="">Any experiment</option>{options.experiments.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select>
        <Select value={priority} onChange={(e) => setPriority(e.target.value)} className="w-auto" aria-label="Priority"><option value="">Any priority</option>{Object.keys(PRIORITY_LABEL).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</Select>
        <div className="ml-auto flex items-center gap-3">
          {overdueCount > 0 && <span className="text-[12.5px] font-medium text-coral-ink">{overdueCount} overdue</span>}
          <span className="meta">{soon} due in 7 days</span>
          <TaskDialog options={options} initial={{ experiment_id: experiment, campaign_id: campaign }} trigger={<Button variant="primary"><Plus className="h-4 w-4" /> New task</Button>} />
        </div>
      </div>

      {view === "board" && (
        <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-5" style={{ minWidth: 0 }}>
          {TASK_STATUSES.map((s) => {
            const col = list.filter((t) => t.status === s).sort((a, b) => PRI_ORDER[a.priority] - PRI_ORDER[b.priority] || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"));
            return (
              <section key={s} onDragOver={(e) => { e.preventDefault(); setOver(s); }} onDragLeave={() => setOver(null)}
                onDrop={(e) => { e.preventDefault(); setOver(null); if (dragId) { const t = tasks.find((x) => x.id === dragId); if (t && (local[t.id] ?? t.status) !== s) move(dragId, s); } setDragId(null); }}
                className={cn("flex min-h-[320px] min-w-[220px] flex-col rounded-md border bg-canvas/60", over === s ? "border-ink bg-lime-wash/60" : "border-rule")} aria-label={STATUS_LABEL[s]}>
                <div className="flex items-center justify-between border-b border-rule px-3 py-2">
                  <span className="text-[12.5px] font-semibold">{STATUS_LABEL[s]}</span><span className="mono text-[11px] text-ink-3">{col.length}</span>
                </div>
                <div className="flex flex-1 flex-col gap-2 p-2">
                  {col.map((t) => (
                    <article key={t.id} draggable onDragStart={() => setDragId(t.id)} onDragEnd={() => setDragId(null)}
                      className={cn("group cursor-grab rounded-sm border bg-paper p-2.5 active:cursor-grabbing", isOverdue(t) ? "border-coral/60" : "border-rule", dragId === t.id && "opacity-50")}>
                      <div className="flex items-start justify-between gap-2">
                        <h4 className={cn("text-[12.5px] font-medium leading-snug", t.status === "completed" && "text-ink-3 line-through")}>{t.title}</h4>
                        <TaskDialog options={options} taskId={t.id} initial={taskInit(t)} trigger={<button className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100" aria-label="Edit task"><Pencil className="h-3.5 w-3.5 text-ink-3" /></button>} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <Badge tone={PRI_TONE[t.priority as keyof typeof PRI_TONE]}>{t.priority}</Badge>
                        {t.created_by === "ai" && <Badge tone="lime"><Sparkles className="h-2.5 w-2.5" />AI</Badge>}
                        {t.campaign_name && <Badge tone="outline" className="max-w-[140px] truncate">{t.campaign_name}</Badge>}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-[11.5px]">
                        <span className="text-ink-2">{t.owner_name ?? "Unassigned"}</span>
                        <span className={cn("mono", isOverdue(t) ? "font-medium text-coral-ink" : "text-ink-3")}>{t.due_date ? fmtDate(t.due_date) : "no date"}</span>
                      </div>
                      <Select value={t.status} onChange={(e) => move(t.id, e.target.value)} className="mt-2 h-6 text-[11.5px] md:hidden" aria-label="Move task">{TASK_STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</Select>
                    </article>
                  ))}
                  {col.length === 0 && <div className="flex flex-1 items-center justify-center rounded-sm border border-dashed border-rule-2 text-[11.5px] text-ink-3">Drop tasks here</div>}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {view === "list" && (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[900px] text-[12.5px]">
            <thead><tr className="border-b border-rule-2 text-left">{["Task", "Owner", "Priority", "Deadline", "Status", "Campaign", "Experiment", ""].map((h) => <th key={h} className="meta px-3 py-2 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {[...list].sort((a, b) => (a.status === "completed" ? 1 : 0) - (b.status === "completed" ? 1 : 0) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")).map((t) => (
                <tr key={t.id} className="border-b border-rule hover:bg-sunk/40">
                  <td className="max-w-[340px] px-3 py-2"><div className={cn("font-medium", t.status === "completed" && "text-ink-3 line-through")}>{t.title}</div>{t.description && <div className="truncate text-[11.5px] text-ink-3">{t.description}</div>}</td>
                  <td className="px-3 py-2">{t.owner_name ?? "—"}</td>
                  <td className="px-3 py-2"><Badge tone={PRI_TONE[t.priority as keyof typeof PRI_TONE]}>{t.priority}</Badge></td>
                  <td className={cn("mono px-3 py-2", isOverdue(t) && "font-medium text-coral-ink")}>{t.due_date ? fmtDate(t.due_date, "long") : "—"}{isOverdue(t) && " · overdue"}</td>
                  <td className="px-3 py-2"><Select value={t.status} onChange={(e) => move(t.id, e.target.value)} className="h-7 w-[120px] text-[12px]" aria-label="Status">{TASK_STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}</Select></td>
                  <td className="px-3 py-2">{t.campaign_id ? <Link href={`/campaigns/${t.campaign_id}`} className="link">{t.campaign_name}</Link> : "—"}</td>
                  <td className="max-w-[180px] truncate px-3 py-2">{t.experiment_title ?? "—"}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    {t.created_by === "ai" && <Badge tone="lime" className="mr-1">AI</Badge>}
                    <TaskDialog options={options} taskId={t.id} initial={taskInit(t)} trigger={<Button size="icon" variant="ghost" aria-label="Edit task"><Pencil className="h-3.5 w-3.5" /></Button>} />
                    <Button size="icon" variant="ghost" aria-label="Delete task" onClick={() => remove(t)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </td>
                </tr>
              ))}
              {list.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-3">No tasks match. Create one, or turn an insight or experiment into tasks.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {view === "deadline" && (
        <div className="grid gap-3 lg:grid-cols-2">
          {([
            ["Overdue", (t: TaskRow) => isOverdue(t)],
            ["Due today", (t: TaskRow) => t.status !== "completed" && t.due_date === today],
            ["Next 7 days", (t: TaskRow) => t.status !== "completed" && !!t.due_date && t.due_date > today && t.due_date <= addDays(today, 7)],
            ["Later", (t: TaskRow) => t.status !== "completed" && !!t.due_date && t.due_date > addDays(today, 7)],
            ["No deadline", (t: TaskRow) => t.status !== "completed" && !t.due_date],
            ["Completed", (t: TaskRow) => t.status === "completed"],
          ] as const).map(([label, fn]) => {
            const items = list.filter(fn).sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
            return (
              <section key={label} className={cn("panel", label === "Overdue" && items.length > 0 && "border-coral/60")}>
                <div className="panel-head"><h3 className={cn("panel-title", label === "Overdue" && items.length > 0 && "text-coral-ink")}>{label}</h3><span className="meta">{items.length}</span></div>
                <ul className="divide-y divide-rule">
                  {items.map((t) => (
                    <li key={t.id} className="flex items-center gap-3 px-4 py-2 text-[12.5px]">
                      <span className="mono w-[86px] shrink-0 text-ink-2">{t.due_date ? fmtDate(t.due_date, "long") : "—"}</span>
                      <span className="flex-1 truncate font-medium">{t.title}</span>
                      <span className="text-ink-3">{t.owner_name ?? "—"}</span>
                      <Badge>{STATUS_LABEL[t.status]}</Badge>
                      {t.status !== "completed" && <Button size="sm" variant="ghost" onClick={() => move(t.id, "completed")}>Complete</Button>}
                    </li>
                  ))}
                  {items.length === 0 && <li className="px-4 py-3 text-[12px] text-ink-3">Nothing here.</li>}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const taskInit = (t: TaskRow) => ({ title: t.title, description: t.description ?? "", status: t.status as "todo", priority: t.priority as "medium", owner_id: t.owner_id ?? "", due_date: t.due_date ?? "", campaign_id: t.campaign_id ?? "", experiment_id: t.experiment_id ?? "" });
