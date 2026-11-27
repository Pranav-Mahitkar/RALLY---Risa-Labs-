"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Dialog, DialogContent, DialogTrigger, Field, Input, Select, Textarea } from "@/components/ui";
import { CAMPAIGN_STATUSES } from "@/lib/schemas";

const intStr = z.string().refine((v) => v === "" || /^\d+$/.test(v), "Whole number ≥ 0");
const Form = z.object({
  campaign_name: z.string().trim().min(2, "Name is required").max(120),
  channel: z.string().trim().min(2, "Channel is required").max(60),
  owner_id: z.string(),
  status: z.enum(CAMPAIGN_STATUSES),
  planned_start: z.string(),
  planned_end: z.string(),
  budget_inr: intStr, registration_goal: intStr, attendee_goal: intStr,
  target_audience: z.string().max(500), objective: z.string().max(500), notes: z.string().max(4000),
}).refine((v) => !v.planned_start || !v.planned_end || v.planned_end >= v.planned_start, { message: "End must be on or after start", path: ["planned_end"] });
type FormT = z.infer<typeof Form>;
export type CampaignFormValues = Partial<Record<keyof FormT, string | number | null>>;

const CHANNELS = ["ambassadors", "paid_social", "creators", "college_partners", "referrals", "organic", "community", "email", "events", "other"];

export function CampaignFormDialog({ team, initial, campaignId, trigger, isSource }: { team: { owner_id: string; owner_name: string }[]; initial?: CampaignFormValues; campaignId?: string; trigger: React.ReactNode; isSource?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const defaults: FormT = {
    campaign_name: "", channel: "", owner_id: "", status: "active", planned_start: "", planned_end: "", budget_inr: "", registration_goal: "", attendee_goal: "", target_audience: "", objective: "", notes: "",
    ...Object.fromEntries(Object.entries(initial ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)])),
  } as FormT;
  const { register, handleSubmit, formState: { errors, isSubmitting }, reset } = useForm<FormT>({ resolver: zodResolver(Form), defaultValues: defaults });
  const onSubmit = async (v: FormT) => {
    setErr(null);
    const n = (s: string) => (s === "" ? null : Number(s));
    const body = { ...v, owner_id: v.owner_id || null, planned_start: v.planned_start || null, planned_end: v.planned_end || null, budget_inr: n(v.budget_inr), registration_goal: n(v.registration_goal), attendee_goal: n(v.attendee_goal), target_audience: v.target_audience || null, objective: v.objective || null, notes: v.notes || null };
    const res = await fetch(campaignId ? `/api/campaigns/${campaignId}` : "/api/campaigns", { method: campaignId ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error + (j.issues ? `: ${j.issues.map((i: { path: string; message: string }) => `${i.path} ${i.message}`).join("; ")}` : "")); return; }
    setOpen(false);
    if (!campaignId && j.campaign_id) router.push(`/campaigns/${j.campaign_id}`); else router.refresh();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { reset(defaults); setErr(null); } }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide title={campaignId ? "Edit campaign" : "New campaign"} description={isSource ? "This campaign came from the workbook. Changes to source fields are marked as edits; the original values are kept and re-imports won't overwrite them." : "Planning fields (budget, goals, status, notes) are app data, not source facts."}>
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          <Field label="Campaign name" error={errors.campaign_name?.message} className="sm:col-span-4"><Input {...register("campaign_name")} aria-invalid={!!errors.campaign_name} /></Field>
          <Field label="Status" className="sm:col-span-2"><Select {...register("status")}>{CAMPAIGN_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
          <Field label="Channel" error={errors.channel?.message} className="sm:col-span-2" hint="Pick or type a channel key">
            <Input list="channel-list" {...register("channel")} aria-invalid={!!errors.channel} />
            <datalist id="channel-list">{CHANNELS.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Owner" className="sm:col-span-2"><Select {...register("owner_id")}><option value="">Unassigned</option>{team.map((t) => <option key={t.owner_id} value={t.owner_id}>{t.owner_name}</option>)}</Select></Field>
          <Field label="Budget allocation (₹)" error={errors.budget_inr?.message} className="sm:col-span-2"><Input inputMode="numeric" className="mono" {...register("budget_inr")} placeholder="e.g. 40000" /></Field>
          <Field label="Planned start" className="sm:col-span-2"><Input type="date" className="mono" {...register("planned_start")} /></Field>
          <Field label="Planned end" error={errors.planned_end?.message} className="sm:col-span-2"><Input type="date" className="mono" {...register("planned_end")} /></Field>
          <div className="hidden sm:col-span-2 sm:block" />
          <Field label="Registration goal" error={errors.registration_goal?.message} className="sm:col-span-3"><Input inputMode="numeric" className="mono" {...register("registration_goal")} /></Field>
          <Field label="Verified attendee goal" error={errors.attendee_goal?.message} className="sm:col-span-3"><Input inputMode="numeric" className="mono" {...register("attendee_goal")} /></Field>
          <Field label="Target audience" className="sm:col-span-6"><Textarea rows={2} {...register("target_audience")} /></Field>
          <Field label="Objective" className="sm:col-span-6"><Textarea rows={2} {...register("objective")} /></Field>
          <Field label="Notes" className="sm:col-span-6"><Textarea rows={3} {...register("notes")} /></Field>
          {err && <p className="text-[12.5px] text-coral-ink sm:col-span-6">{err}</p>}
          <div className="flex justify-end gap-2 sm:col-span-6">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={isSubmitting}>{campaignId ? "Save campaign" : "Create campaign"}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
