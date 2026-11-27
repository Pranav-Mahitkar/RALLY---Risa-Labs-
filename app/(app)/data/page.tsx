import { getAppContext } from "@/lib/server/context";
import { getOptions } from "@/lib/server/options";
import { getSql } from "@/lib/db";
import { getEffectiveTargets, getTargetHistory } from "@/lib/analytics/metrics";
import { getDataQualityReport } from "@/lib/analytics/quality";
import { getScenarioForecast } from "@/lib/analytics/forecast";
import { makeSnapshot } from "@/lib/analytics/snapshot";
import { METRIC_DEFINITIONS, RULES } from "@/lib/definitions";
import { PageHeader } from "@/components/page-header";
import { DataTabs } from "@/components/data-tabs";
import { ImportControls } from "@/components/import-controls";
import { MarketingEditor, PeopleRecordsEditor, TargetsEditor } from "@/components/data-editors";
import { ScenarioEditor } from "@/components/scenario-editor";
import { ForecastView } from "@/components/forecast-view";
import { Badge } from "@/components/ui";
import { fmtDate, fmtInr, fmtInt } from "@/lib/format";

export const metadata = { title: "Data & Assumptions" };

export default async function DataPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const ctx = await getAppContext();
  if (!ctx.ok) return null;
  const sql = getSql();
  const [{ tab }, targets, effective, dq, forecast, options, runs, tables] = await Promise.all([
    searchParams, getTargetHistory(), getEffectiveTargets(makeSnapshot(ctx.asOf)), getDataQualityReport(ctx.asOf), getScenarioForecast(), getOptions(),
    sql<{ id: string; started_at: string; status: string; file_name: string; triggered_by: string; counts: Record<string, { rows: number; unique: number; upserted: number }>; duplicates: Record<string, { identical: number; conflicting: number; ids: string[] }>; validations: { check: string; ok: boolean; expected: string; actual: string }[]; errors: { sheet: string; message: string }[] }[]>`
      select id, started_at::text, status, file_name, triggered_by, counts, duplicates, validations, errors from import_runs order by started_at desc limit 6`,
    sql<{ t: string; source: number; app: number; edited: number }[]>`
      select 'Campaigns' as t, count(*) filter (where origin='source')::int as source, count(*) filter (where origin='app')::int as app, count(*) filter (where edited_at is not null)::int as edited from campaigns
      union all select 'Daily Marketing', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, count(*) filter (where edited_at is not null)::int from marketing_daily
      union all select 'People', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, count(*) filter (where edited_at is not null)::int from people
      union all select 'Interest and Engagement', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, 0 from interactions
      union all select 'Registrations', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, 0 from registrations
      union all select 'Registration History', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, 0 from registration_history
      union all select 'Check-ins', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, 0 from checkins
      union all select 'Targets', count(*) filter (where origin='source')::int, count(*) filter (where origin='app')::int, count(*) filter (where edited_at is not null)::int from target_versions`,
  ]);
  const last = runs[0];
  const m = ctx.meta;

  const datasetTab = (
    <>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Historical dataset</h2><Badge tone="amber">synthetic benchmark</Badge></div>
        <div className="grid gap-4 p-4 lg:grid-cols-[1fr_1.3fr]">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12.5px]">
            {[["Event", m.event_name], ["Event dates", `${fmtDate(m.event_start_date)} – ${fmtDate(m.event_end_date, "long")}`], ["Coverage", `${fmtDate(m.history_start, "long")} – ${fmtDate(m.history_end, "long")}`], ["Timezone", m.timezone], ["Currency", m.currency], ["Fictional", m.fictional ? "Yes, all records are synthetic" : "No"]].map(([k, v]) => <div key={k}><dt className="text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
          <div className="flex flex-col gap-3 text-[12.5px] text-ink-2">
            <p>RALLY treats this workbook as a past festival to benchmark against, not as live current-year data. The original files ship unmodified and can be downloaded. The Sponsor Dataset is kept as a reference only and is not loaded into the growth model (Challenge A).</p>
            <ImportControls />
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Source tables</h2><span className="meta">rows in the database by origin</span></div>
        <table className="w-full text-[12.5px]">
          <thead><tr className="border-b border-rule-2 text-left"><th className="meta px-4 py-2 font-normal">Workbook sheet → table</th><th className="meta px-4 py-2 text-right font-normal">Source rows</th><th className="meta px-4 py-2 text-right font-normal">App-created</th><th className="meta px-4 py-2 text-right font-normal">Edited source rows</th></tr></thead>
          <tbody>{tables.map((t) => <tr key={t.t} className="border-b border-rule"><td className="px-4 py-2">{t.t}</td><td className="mono px-4 py-2 text-right">{fmtInt(t.source)}</td><td className="mono px-4 py-2 text-right">{fmtInt(t.app)}</td><td className="mono px-4 py-2 text-right">{fmtInt(t.edited)}</td></tr>)}</tbody>
        </table>
        <p className="px-4 py-2.5 text-[11.5px] text-ink-3">Stable source IDs are primary keys (person_id, campaign_id, registration_id, interaction_id, history_id, event_id, activity_id). Re-importing upserts source rows only. App-created rows and edited source rows are never overwritten.</p>
      </section>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Import status</h2>{last && <Badge tone={last.status === "succeeded" ? "good" : last.status === "failed" ? "coral" : "amber"}>{last.status.replace(/_/g, " ")}</Badge>}</div>
        {last ? (
          <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div>
              <div className="meta mb-2">Last run {new Date(last.started_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} · {last.file_name} · via {last.triggered_by}</div>
              <table className="w-full text-[12.5px]">
                <thead><tr className="border-b border-rule-2 text-left"><th className="meta py-1.5 font-normal">Sheet</th><th className="meta py-1.5 text-right font-normal">Rows read</th><th className="meta py-1.5 text-right font-normal">Unique IDs</th><th className="meta py-1.5 text-right font-normal">Duplicates collapsed</th></tr></thead>
                <tbody>{Object.entries(last.counts).map(([k, c]) => <tr key={k} className="border-b border-rule"><td className="py-1.5">{k}</td><td className="mono py-1.5 text-right">{fmtInt(c.rows)}</td><td className="mono py-1.5 text-right">{fmtInt(c.unique)}</td><td className="mono py-1.5 text-right">{fmtInt((last.duplicates[k]?.identical ?? 0) + (last.duplicates[k]?.conflicting ?? 0))}</td></tr>)}</tbody>
              </table>
              <div className="mt-2 text-[11.5px] text-ink-3">Collapsed IDs: {Object.entries(last.duplicates).filter(([, d]) => d.ids.length).map(([k, d]) => `${k}: ${d.ids.slice(0, 6).join(", ")}${d.ids.length > 6 ? ` +${d.ids.length - 6}` : ""}`).join(" · ") || "none"}</div>
            </div>
            <div>
              <div className="meta mb-2">Validation checks</div>
              <ul className="space-y-1.5 text-[12.5px]">{last.validations.map((v) => <li key={v.check} className="flex gap-2"><Badge tone={v.ok ? "good" : "coral"}>{v.ok ? "pass" : "fail"}</Badge><span>{v.check}<span className="mono block text-[11px] text-ink-3">expected {v.expected} · got {v.actual}</span></span></li>)}</ul>
              {last.errors.length > 0 && <ul className="mt-3 space-y-1 text-[12px] text-coral-ink">{last.errors.slice(0, 8).map((e, i) => <li key={i}>{e.sheet}: {e.message}</li>)}</ul>}
            </div>
          </div>
        ) : <p className="p-4 text-[12.5px] text-ink-3">No import has run yet.</p>}
      </section>
    </>
  );

  const rulesTab = (
    <>
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Metric definitions</h2><span className="meta">identical in the dashboard, campaign pages, PDF and AI tools</span></div>
        <table className="w-full text-[12.5px]"><tbody>{METRIC_DEFINITIONS.map((d) => <tr key={d.metric} className="border-b border-rule align-top"><td className="w-[260px] px-4 py-2 font-medium">{d.metric}</td><td className="mono px-4 py-2 text-[11.5px] text-ink-2">{d.formula}</td><td className="px-4 py-2 text-right"><Badge tone={d.kind === "anonymous" ? "outline" : d.kind === "people" ? "ink" : "neutral"}>{d.kind}</Badge></td></tr>)}</tbody></table>
      </section>
      <div className="grid gap-4 lg:grid-cols-3">
        {([["Historical snapshot logic", RULES.snapshot], ["Deduplication rules", RULES.dedup], ["Attribution assumptions", RULES.attribution]] as const).map(([t, list]) => (
          <section key={t} className="panel"><div className="panel-head"><h2 className="panel-title">{t}</h2></div><ul className="list-disc space-y-1.5 py-3 pl-8 pr-4 text-[12.5px] text-ink-2">{list.map((r) => <li key={r}>{r}</li>)}</ul></section>
        ))}
      </div>
    </>
  );

  const targetsTab = (
    <section className="panel">
      <div className="panel-head"><h2 className="panel-title">Target versions</h2><span className="meta">in effect at {ctx.asOf}: {effective?.target_version ?? "none"} · budget {fmtInr(effective?.marketing_budget_inr)}</span></div>
      <TargetsEditor rows={[...targets]} effectiveId={effective?.target_id ?? null} />
    </section>
  );

  const scenarioTab = forecast ? (
    <>
      <section className="panel"><div className="panel-head"><h2 className="panel-title">Forecast for {forecast.scenario.festival_name}, {forecast.scenario.city}</h2><span className="meta">observed · assumption · projection</span></div><ForecastView f={forecast} /></section>
      <section className="panel"><div className="panel-head"><h2 className="panel-title">Edit scenario assumptions</h2><span className="meta">changes update the forecast, Strategy Brief and AI answers</span></div>
        <ScenarioEditor s={forecast.scenario} observed={{ cpr: forecast.benchmark.cost_per_registration, show: forecast.benchmark.show_rate, walk: forecast.benchmark.walkin_uplift, idreg: forecast.benchmark.identified_to_reg }} />
      </section>
    </>
  ) : <p className="text-[13px] text-ink-3">Scenario not seeded. Run npm run db:seed.</p>;

  const qualityTab = (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="panel">
        <div className="panel-head"><h2 className="panel-title">Handled in the numbers</h2><span className="meta">at {ctx.asOf}</span></div>
        <table className="w-full text-[12.5px]"><tbody>
          {[["Check-in events (deduplicated)", dq.checkins.total_events], ["Admitted + verified external events", dq.checkins.admitted_verified_external_events], ["…distinct people (verified attendees)", dq.checkins.distinct_verified_external], ["Repeat admissions counted once", dq.checkins.repeat_admissions], ["Denied check-ins excluded", dq.checkins.denied], ["Pending or unverified excluded", dq.checkins.pending_or_unverified], ["Internal / staff / test admissions excluded", dq.checkins.non_external_admitted], ["Check-in events with no campaign", dq.checkins.unattributed_events], ["Verified walk-ins (no registration)", dq.checkins.walkin_attendees], ["Internal registrations excluded", dq.registrations.internal_registrations_excluded], ["Identified external people without a registration", dq.registrations.identified_without_registration], ["Vendor credit rows", dq.spend.credit_rows], ["Ledger adjustment rows", dq.spend.ledger_adjustment_rows]].map(([k, v]) => <tr key={String(k)} className="border-b border-rule"><td className="px-4 py-1.5">{k}</td><td className="mono px-4 py-1.5 text-right">{fmtInt(Number(v))}</td></tr>)}
          <tr className="border-b border-rule"><td className="px-4 py-1.5">Vendor credits total</td><td className="mono px-4 py-1.5 text-right">{fmtInr(dq.spend.credit_total)}</td></tr>
        </tbody></table>
      </section>
      <div className="flex flex-col gap-4">
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Standing caveats</h2></div><ul className="list-disc space-y-1.5 py-3 pl-8 pr-4 text-[12.5px] text-ink-2">{dq.caveats.map((c) => <li key={c}>{c}</li>)}</ul></section>
        <section className="panel"><div className="panel-head"><h2 className="panel-title">Missing from the dataset</h2><span className="meta">the AI analyst refuses these</span></div><ul className="list-disc space-y-1.5 py-3 pl-8 pr-4 text-[12.5px] text-ink-2">{dq.not_in_dataset.map((c) => <li key={c}>{c}</li>)}</ul></section>
        <section className="panel p-4 text-[12.5px]"><div className="font-semibold">Edits in this workspace</div><p className="mt-1 text-ink-2">{fmtInt(dq.edits.edited_source_rows)} edited source rows and {fmtInt(dq.edits.app_created_rows)} app-created rows. {dq.campaigns.without_budget} campaign(s) have no budget allocation.</p></section>
      </div>
    </div>
  );

  const editTab = (
    <>
      <section className="panel"><div className="panel-head"><h2 className="panel-title">Daily marketing records</h2><span className="meta">spend and anonymous activity</span></div><MarketingEditor campaigns={options.campaigns} defaultDate={ctx.asOf} /></section>
      <section className="panel"><div className="panel-head"><h2 className="panel-title">Registrations, status changes and check-ins</h2><span className="meta">people-level records</span></div><PeopleRecordsEditor campaigns={options.campaigns} defaultDate={ctx.asOf} /></section>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Data & Assumptions" sub="What the numbers are made of: the source workbook, how it was imported and deduplicated, every metric definition, the targets in force, and the assumptions behind the forecast." />
      <DataTabs initial={tab} tabs={[
        { id: "dataset", label: "Dataset & import", content: datasetTab },
        { id: "rules", label: "Definitions & rules", content: rulesTab },
        { id: "targets", label: "Targets", content: targetsTab },
        { id: "scenario", label: "Scenario & forecast", content: scenarioTab },
        { id: "quality", label: "Data quality", content: qualityTab },
        { id: "edit", label: "Edit data", content: editTab },
      ]} />
    </div>
  );
}
