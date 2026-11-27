"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Dialog, DialogContent, DialogTrigger, Field, Input, Select, Textarea } from "@/components/ui";
import { EXPERIMENT_DECISIONS, EXPERIMENT_STATUSES, KPI_METRIC_KEYS } from "@/lib/schemas";
import type { Experiment } from "@/lib/analytics/experiments";

const KPI_LABELS: Record<string, string> = {
  registration_to_attendance_rate: "Registration → attendance rate (0–1)", cost_per_registration: "Cost per registration (₹)", cost_per_verified_attendee: "Cost per verified attendee (₹)",
  click_to_start_rate: "Click → start rate (0–1)", start_to_registration_rate: "Identified starter → registration (0–1)", registrations: "Registrations (count)", verified_attendees: "Verified attendees (count)",
};
export const DECISION_TEXT: Record<string, string> = { double_down: "Double down", invest: "Invest", test: "Test small", reduce: "Reduce", reject: "Reject" };

const num = (min: number, max: number) => z.string().refine((v) => v !== "" && !Number.isNaN(Number(v)) && Number(v) >= min && Number(v) <= max, `${min}–${max}`);
const optNum = z.string().refine((v) => v === "" || !Number.isNaN(Number(v)), "Number");
const Form = z.object({
  title: z.string().trim().min(3).max(160), description: z.string().max(4000), rationale: z.string().max(4000),
  linked_campaign_id: z.string(), owner_id: z.string(),
  impact: num(1, 10), confidence: num(1, 10), ease: num(1, 10),
  impact_note: z.string(), confidence_note: z.string(), ease_note: z.string(),
  est_incremental_registrations: num(0, 100000), est_incremental_attendees: num(0, 100000), overlap_pct: num(0, 100), estimate_basis: z.string(),
  budget_inr: num(0, 100000000), resources: z.string(), timeline: z.string(), start_date: z.string(), end_date: z.string(),
  test_design: z.string(), primary_kpi: z.string(), kpi_metric: z.string(), kpi_direction: z.enum(["higher", "lower"]),
  success_value: optNum, failure_value: optNum, secondary_kpis: z.string(), risks: z.string(), success_threshold: z.string(), failure_threshold: z.string(), critical_variable: z.string(), corrective_action: z.string(),
  status: z.enum(EXPERIMENT_STATUSES), decision: z.enum(EXPERIMENT_DECISIONS), priority_override: optNum,
}).refine((v) => Number(v.est_incremental_attendees) <= Number(v.est_incremental_registrations) * 1.2 + 50, { message: "Attendees look high relative to registrations", path: ["est_incremental_attendees"] });
type FormT = z.infer<typeof Form>;

export function ExperimentFormDialog({ exp, team, campaigns, trigger }: { exp?: Experiment; team: { owner_id: string; owner_name: string }[]; campaigns: { campaign_id: string; campaign_name: string }[]; trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const s = (v: unknown) => (v == null ? "" : String(v));
  const defaults: FormT = {
    title: s(exp?.title), description: s(exp?.description), rationale: s(exp?.rationale), linked_campaign_id: s(exp?.linked_campaign_id), owner_id: s(exp?.owner_id),
    impact: s(exp?.impact ?? 5), confidence: s(exp?.confidence ?? 5), ease: s(exp?.ease ?? 5), impact_note: s(exp?.impact_note), confidence_note: s(exp?.confidence_note), ease_note: s(exp?.ease_note),
    est_incremental_registrations: s(exp?.est_incremental_registrations ?? 0), est_incremental_attendees: s(exp?.est_incremental_attendees ?? 0), overlap_pct: s(exp?.overlap_pct ?? 0), estimate_basis: s(exp?.estimate_basis),
    budget_inr: s(exp?.budget_inr ?? 0), resources: s(exp?.resources), timeline: s(exp?.timeline), start_date: s(exp?.start_date), end_date: s(exp?.end_date),
    test_design: s(exp?.test_design), primary_kpi: s(exp?.primary_kpi), kpi_metric: s(exp?.kpi_metric), kpi_direction: exp?.kpi_direction ?? "higher",
    success_value: s(exp?.success_value), failure_value: s(exp?.failure_value), secondary_kpis: (exp?.secondary_kpis ?? []).join("\n"), risks: s(exp?.risks),
    success_threshold: s(exp?.success_threshold), failure_threshold: s(exp?.failure_threshold), critical_variable: s(exp?.critical_variable), corrective_action: s(exp?.corrective_action), status: (exp?.status as FormT["status"]) ?? "proposed", decision: exp?.decision ?? "test", priority_override: s(exp?.priority_override),
  };
  const { register, handleSubmit, watch, formState: { errors, isSubmitting }, reset } = useForm<FormT>({ resolver: zodResolver(Form), defaultValues: defaults });
  const ice = Number(watch("impact")) * Number(watch("confidence")) * Number(watch("ease"));
  const net = Math.round(Number(watch("est_incremental_attendees")) * (1 - Number(watch("overlap_pct")) / 100));
  const onSubmit = async (v: FormT) => {
    setErr(null);
    const n = (x: string) => (x === "" ? null : Number(x));
    const t = (x: string) => (x.trim() === "" ? null : x.trim());
    const body = {
      ...v, linked_campaign_id: v.linked_campaign_id || null, owner_id: v.owner_id || null,
      impact: Number(v.impact), confidence: Number(v.confidence), ease: Number(v.ease), impact_note: t(v.impact_note), confidence_note: t(v.confidence_note), ease_note: t(v.ease_note),
      est_incremental_registrations: Number(v.est_incremental_registrations), est_incremental_attendees: Number(v.est_incremental_attendees), overlap_pct: Number(v.overlap_pct), estimate_basis: t(v.estimate_basis),
      budget_inr: Math.round(Number(v.budget_inr)), resources: t(v.resources), timeline: t(v.timeline), start_date: v.start_date || null, end_date: v.end_date || null,
      test_design: t(v.test_design), primary_kpi: t(v.primary_kpi), kpi_metric: v.kpi_metric || null, success_value: n(v.success_value), failure_value: n(v.failure_value),
      secondary_kpis: v.secondary_kpis.split("\n").map((x) => x.trim()).filter(Boolean), risks: t(v.risks), success_threshold: t(v.success_threshold), failure_threshold: t(v.failure_threshold), critical_variable: t(v.critical_variable), corrective_action: t(v.corrective_action),
      priority_override: n(v.priority_override), baseline_channel_ids: exp?.baseline_channel_ids?.length ? exp.baseline_channel_ids : v.linked_campaign_id ? [v.linked_campaign_id] : [],
    };
    const res = await fetch(exp ? `/api/experiments/${exp.id}` : "/api/experiments", { method: exp ? "PATCH" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error + (j.issues ? `: ${j.issues.map((i: { path: string; message: string }) => `${i.path} ${i.message}`).join("; ")}` : "")); return; }
    setOpen(false); router.refresh();
  };
  const SPAN: Record<number, string> = { 2: "sm:col-span-2", 3: "sm:col-span-3", 6: "sm:col-span-6" };
  const F = ({ name, label, area, span = 2, hint, type }: { name: keyof FormT; label: string; area?: boolean; span?: number; hint?: string; type?: string }) => (
    <Field key={name} label={label} error={errors[name]?.message as string | undefined} hint={hint} className={SPAN[span]}>
      {area ? <Textarea rows={2} {...register(name)} /> : <Input type={type} className={type === "date" || /inr|pct|value|incremental|override/.test(name) ? "mono" : undefined} {...register(name)} />}
    </Field>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { reset(defaults); setErr(null); } }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent wide title={exp ? `Edit: ${exp.title}` : "New growth experiment"} description="Estimates are planning assumptions. Results only come from data recorded for the linked campaign inside the experiment window.">
        <form onSubmit={handleSubmit(onSubmit)} className="grid grid-cols-1 gap-3 sm:grid-cols-6">
          {F({ name: "title", label: "Title", span: 6 })}
          {F({ name: "description", label: "Concept", area: true, span: 6 })}
          {F({ name: "rationale", label: "Strategic rationale", area: true, span: 6 })}
          <div className="sm:col-span-6 mt-1 flex items-baseline justify-between border-t border-rule pt-3"><span className="text-[13px] font-semibold">ICE scoring</span><span className="mono text-[12px]">ICE = {Number.isFinite(ice) ? ice : "—"} / 1,000</span></div>
          {F({ name: "impact", label: "Impact (1–10)" })}{F({ name: "confidence", label: "Confidence (1–10)" })}{F({ name: "ease", label: "Ease (1–10)" })}
          {F({ name: "impact_note", label: "Why this impact" })}{F({ name: "confidence_note", label: "Why this confidence" })}{F({ name: "ease_note", label: "Why this ease" })}
          <div className="sm:col-span-6 mt-1 flex items-baseline justify-between border-t border-rule pt-3"><span className="text-[13px] font-semibold">Estimated contribution (assumption)</span><span className="mono text-[12px]">net after overlap ≈ {Number.isFinite(net) ? net : "—"} attendees</span></div>
          {F({ name: "est_incremental_registrations", label: "Incremental registrations" })}{F({ name: "est_incremental_attendees", label: "Incremental verified attendees" })}{F({ name: "overlap_pct", label: "Overlap with higher-ranked ideas (%)" })}
          {F({ name: "estimate_basis", label: "Estimate basis (show your arithmetic)", area: true, span: 6 })}
          <div className="sm:col-span-6 mt-1 border-t border-rule pt-3 text-[13px] font-semibold">Execution</div>
          {F({ name: "budget_inr", label: "Budget (₹)" })}
          <Field label="Owner" className="sm:col-span-2"><Select {...register("owner_id")}><option value="">Unassigned</option>{team.map((t) => <option key={t.owner_id} value={t.owner_id}>{t.owner_name}</option>)}</Select></Field>
          <Field label="Linked campaign" className="sm:col-span-2" hint="Results are measured on this campaign"><Select {...register("linked_campaign_id")}><option value="">None</option>{campaigns.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</Select></Field>
          {F({ name: "start_date", label: "Window start", type: "date" })}{F({ name: "end_date", label: "Window end", type: "date" })}{F({ name: "timeline", label: "Timeline (text)" })}
          {F({ name: "resources", label: "Resources", area: true, span: 6 })}
          {F({ name: "test_design", label: "Test design", area: true, span: 6 })}
          <div className="sm:col-span-6 mt-1 border-t border-rule pt-3 text-[13px] font-semibold">KPIs and thresholds</div>
          {F({ name: "primary_kpi", label: "Primary KPI (text)", span: 6 })}
          <Field label="KPI metric for monitoring" className="sm:col-span-2"><Select {...register("kpi_metric")}><option value="">None</option>{KPI_METRIC_KEYS.map((k) => <option key={k} value={k}>{KPI_LABELS[k]}</option>)}</Select></Field>
          <Field label="Better when" className="sm:col-span-2"><Select {...register("kpi_direction")}><option value="higher">higher</option><option value="lower">lower</option></Select></Field>
          <div className="hidden sm:col-span-2 sm:block" />
          {F({ name: "success_value", label: "Success value" })}{F({ name: "failure_value", label: "Failure value" })}<div className="hidden sm:col-span-2 sm:block" />
          {F({ name: "critical_variable", label: "Critical variable", span: 6 })}
          {F({ name: "success_threshold", label: "Success threshold (text)", span: 3 })}{F({ name: "failure_threshold", label: "Failure threshold (text)", span: 3 })}
          <Field label="Secondary KPIs (one per line)" className="sm:col-span-3"><Textarea rows={3} {...register("secondary_kpis")} /></Field>
          <Field label="Risks" className="sm:col-span-3"><Textarea rows={3} {...register("risks")} /></Field>
          {F({ name: "corrective_action", label: "Corrective action when performance changes", area: true, span: 6 })}
          <div className="sm:col-span-6 mt-1 border-t border-rule pt-3 text-[13px] font-semibold">Decision</div>
          <Field label="Status" className="sm:col-span-2"><Select {...register("status")}>{EXPERIMENT_STATUSES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
          <Field label="Investment decision" className="sm:col-span-2"><Select {...register("decision")}>{EXPERIMENT_DECISIONS.map((d) => <option key={d} value={d}>{DECISION_TEXT[d]}</option>)}</Select></Field>
          {F({ name: "priority_override", label: "Manual rank (optional)", hint: "Overrides ICE ordering" })}
          {err && <p className="text-[12.5px] text-coral-ink sm:col-span-6">{err}</p>}
          <div className="flex justify-end gap-2 sm:col-span-6"><Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" variant="primary" loading={isSubmitting}>{exp ? "Save experiment" : "Add experiment"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
