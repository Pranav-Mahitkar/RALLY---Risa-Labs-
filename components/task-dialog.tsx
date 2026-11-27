"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Dialog, DialogContent, DialogTrigger, Field, Input, Select, Textarea } from "@/components/ui";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/schemas";
import { STATUS_LABEL } from "@/lib/labels";

export type Options = {
  team: { owner_id: string; owner_name: string }[];
  campaigns: { campaign_id: string; campaign_name: string }[];
  experiments: { id: string; title: string }[];
};

const FormSchema = z.object({
  title: z.string().trim().min(3, "At least 3 characters").max(200),
  description: z.string().max(4000),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  owner_id: z.string(),
  due_date: z.string().refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date"),
  campaign_id: z.string(),
  experiment_id: z.string(),
});
type FormT = z.infer<typeof FormSchema>;

export function TaskDialog({ options, initial, taskId, trigger, title }: { options: Options; initial?: Partial<FormT>; taskId?: string; trigger: React.ReactNode; title?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const defaults: FormT = { title: "", description: "", status: "todo", priority: "medium", owner_id: "", due_date: "", campaign_id: "", experiment_id: "", ...stripNull(initial ?? {}) };
  const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm<FormT>({ resolver: zodResolver(FormSchema), defaultValues: defaults });
  const onSubmit = async (v: FormT) => {
    setErr(null);
    const body = { ...v, description: v.description || null, owner_id: v.owner_id || null, due_date: v.due_date || null, campaign_id: v.campaign_id || null, experiment_id: v.experiment_id || null };
    const res = await fetch(taskId ? `/api/tasks/${taskId}` : "/api/tasks", { method: taskId ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error + (j.issues ? `: ${j.issues.map((i: { path: string; message: string }) => `${i.path} ${i.message}`).join("; ")}` : "")); return; }
    setOpen(false);
    if (!taskId) reset(defaults);
    router.refresh();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) reset(defaults); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title ?? (taskId ? "Edit task" : "New task")} description="Tasks are saved to the database and appear on the Tasks board.">
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-2 gap-3">
          <Field label="Title" error={errors.title?.message} className="col-span-2"><Input autoFocus {...register("title")} aria-invalid={!!errors.title} /></Field>
          <Field label="Description" className="col-span-2"><Textarea rows={3} {...register("description")} /></Field>
          <Field label="Owner"><Select {...register("owner_id")}><option value="">Unassigned</option>{options.team.map((t) => <option key={t.owner_id} value={t.owner_id}>{t.owner_name}</option>)}</Select></Field>
          <Field label="Deadline" error={errors.due_date?.message}><Input type="date" className="mono" {...register("due_date")} /></Field>
          <Field label="Status"><Select {...register("status")}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select></Field>
          <Field label="Priority"><Select {...register("priority")}>{TASK_PRIORITIES.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}</Select></Field>
          <Field label="Campaign"><Select {...register("campaign_id")}><option value="">None</option>{options.campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</Select></Field>
          <Field label="Experiment"><Select {...register("experiment_id")}><option value="">None</option>{options.experiments.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></Field>
          {err && <p className="col-span-2 text-[12.5px] text-coral-ink">{err}</p>}
          <div className="col-span-2 mt-1 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={isSubmitting}>{taskId ? "Save task" : "Create task"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function stripNull<T extends Record<string, unknown>>(o: T): Partial<FormT> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as Partial<FormT>;
}
