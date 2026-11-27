import { getSql } from "../db";
import { fmtInr, fmtInt, fmtPct } from "../format";
import { getBudgetPerformance, getCampaignMetrics, getFunnelMetrics, getGrowthSnapshot, portfolioTotals, type CampaignMetrics } from "./metrics";
import { addDays, daysBetween, todayIST } from "./snapshot";
import { getDataQualityReport } from "./quality";
import { getExperimentPerformance, listExperiments } from "./experiments";

/**
 * Deterministic insight + recommendation engine. Every insight is produced by
 * an explicit rule over values computed in metrics.ts; the evidence shown is
 * the exact numbers the rule used. No hardcoded sentences about specific
 * campaigns — names and numbers come from the database.
 */
export type Insight = {
  id: string;
  kind: "pacing" | "budget" | "efficiency" | "conversion" | "momentum" | "opportunity" | "data_quality" | "experiment" | "execution";
  severity: "critical" | "warning" | "info" | "positive";
  title: string;
  summary: string;
  evidence: { label: string; value: string }[];
  why: string;
  expected: string;
  risk: string;
  next_action: string;
  campaign_id?: string;
  experiment_id?: string;
  task?: { title: string; description: string; owner_id: string | null; priority: "low" | "medium" | "high" | "urgent"; campaign_id?: string | null; experiment_id?: string | null };
};

const SEV = { critical: 0, warning: 1, positive: 2, info: 3 } as const;

export async function getInsights(asOf: string): Promise<Insight[]> {
  const [snap, camps, funnel, budget, dq, recent, prior, exps] = await Promise.all([
    getGrowthSnapshot(asOf),
    getCampaignMetrics({ asOf }),
    getFunnelMetrics(asOf),
    getBudgetPerformance(asOf),
    getDataQualityReport(asOf),
    getCampaignMetrics({ asOf, from: addDays(asOf, -6) }),
    getCampaignMetrics({ asOf: addDays(asOf, -7), from: addDays(asOf, -13) }),
    listExperiments(),
  ]);
  const out: Insight[] = [];
  const ev = snap.event;
  const preEvent = ev ? asOf < ev.event_start_date : true;
  const t = snap.targets;
  const active = camps.filter((c) => c.spend > 0 || c.registrants > 0);
  const tot = portfolioTotals(active);

  // 1. Target pacing
  if (t && ev) {
    if (preEvent) {
      const regsLast14 = recent.reduce((a, c) => a + c.registrants, 0) + prior.reduce((a, c) => a + c.registrants, 0);
      const daysLeft = Math.max(0, daysBetween(asOf, ev.event_start_date));
      const projected = snap.counts.registrants + (regsLast14 / 14) * daysLeft;
      const gap = t.registration_goal - projected;
      const expected = snap.kpis.find((k) => k.key === "registrants")?.expected ?? null;
      out.push({
        id: "pacing-registrations", kind: "pacing", severity: gap > t.registration_goal * 0.05 ? "critical" : gap > 0 ? "warning" : "positive",
        title: gap > 0 ? `Registrations on pace to miss goal by ~${fmtInt(gap)}` : "Registrations on pace to reach goal",
        summary: `At the last-14-day rate, registrants reach ~${fmtInt(projected)} by ${ev.event_start_date} against a goal of ${fmtInt(t.registration_goal)}.`,
        evidence: [
          { label: "Registrants now", value: fmtInt(snap.counts.registrants) },
          { label: "Expected under linear pacing", value: expected != null ? fmtInt(expected) : "—" },
          { label: "Registrants, last 14 days", value: fmtInt(regsLast14) },
          { label: "Days to event", value: String(daysLeft) },
          { label: `Goal (${t.target_version})`, value: fmtInt(t.registration_goal) },
        ],
        why: "Projection = current registrants + (registrants in the last 14 days ÷ 14) × days left. It assumes the recent rate continues.",
        expected: gap > 0 ? `Closing the gap needs ~${fmtInt(gap / Math.max(1, daysLeft))} extra registrants per day.` : "Hold the current mix; protect show-up rate.",
        risk: "Late-campaign registrations often spike just before events; a linear rate can understate the final count.",
        next_action: gap > 0 ? "Shift remaining budget toward the channel with the lowest cost per registration and launch a registration push." : "Move effort from acquisition to confirmation reminders.",
        task: gap > 0 ? { title: "Plan registration push to close pacing gap", description: `Projected registrants ~${fmtInt(projected)} vs goal ${fmtInt(t.registration_goal)} (snapshot ${asOf}).`, owner_id: null, priority: "high" } : undefined,
      });
    } else {
      const gap = t.unique_external_visitors_goal - snap.counts.attendees;
      out.push({
        id: "pacing-attendance", kind: "pacing", severity: gap > 0 ? "warning" : "positive",
        title: gap > 0 ? `Verified attendance ${fmtInt(gap)} short of goal` : `Attendance goal exceeded by ${fmtInt(-gap)}`,
        summary: `${fmtInt(snap.counts.attendees)} distinct verified external attendees against a goal of ${fmtInt(t.unique_external_visitors_goal)} (${fmtPct(snap.counts.attendees / t.unique_external_visitors_goal)}).`,
        evidence: [
          { label: "Verified external attendees", value: fmtInt(snap.counts.attendees) },
          { label: "Of which walk-ins", value: fmtInt(snap.counts.walkin_attendees) },
          { label: "Registrants", value: fmtInt(snap.counts.registrants) },
          { label: "Registered → attended", value: fmtPct(snap.counts.registered_attendees / Math.max(1, snap.counts.registrants)) },
        ],
        why: "Attendance = distinct external people with admitted + verified check-ins.",
        expected: gap > 0 ? `At the observed show-up rate, ~${fmtInt(gap / Math.max(0.01, snap.counts.registered_attendees / Math.max(1, snap.counts.registrants)))} more registrants would have been needed.` : "Use this cohort's channel mix as the benchmark.",
        risk: "Registration volume alone does not close an attendance gap if show-up rate stays flat.",
        next_action: "For the next festival, prioritise channels with high registration-to-attendance rates and add confirmation reminders.",
      });
    }
  }

  // 2. Budget pacing
  if (budget.budget != null && ev) {
    const campaignOver = asOf <= ev.campaign_end_date;
    if (campaignOver && budget.projected_variance != null && Math.abs(budget.projected_variance) > budget.budget * 0.05) {
      const over = budget.projected_variance > 0;
      out.push({
        id: "budget-pacing", kind: "budget", severity: over ? "critical" : "info",
        title: over ? `Spend on track to exceed budget by ${fmtInr(budget.projected_variance)}` : `Spend on track to leave ${fmtInr(-budget.projected_variance)} unused`,
        summary: `Projected total ${fmtInr(budget.projected_total)} vs approved ${fmtInr(budget.budget)} at the 14-day run-rate of ${fmtInr(budget.daily_run_rate_14)}/day.`,
        evidence: [
          { label: "Spent (net)", value: fmtInr(budget.spent) }, { label: "Approved budget", value: fmtInr(budget.budget) },
          { label: "14-day run-rate", value: `${fmtInr(budget.daily_run_rate_14)}/day` }, { label: "Days to campaign end", value: String(budget.days_to_campaign_end) },
        ],
        why: "Projection = net spend + 14-day average daily spend × days left to the planned campaign end.",
        expected: over ? "Cap daily spend to stay inside the approved budget." : "Redeploy unused budget to the most efficient channel before the event.",
        risk: "Vendor credits post irregularly and can move the net figure.",
        next_action: over ? "Set daily caps on the highest-cost channel." : "Reallocate to the lowest cost-per-attendee channel.",
        task: { title: over ? "Cap daily spend to stay within approved budget" : "Reallocate projected unused budget", description: `Projected ${fmtInr(budget.projected_total)} vs budget ${fmtInr(budget.budget)} (snapshot ${asOf}).`, owner_id: null, priority: over ? "urgent" : "medium" },
      });
    } else {
      out.push({
        id: "budget-status", kind: "budget", severity: (budget.used_share ?? 0) > 1 ? "critical" : "info",
        title: `${fmtPct(budget.used_share ?? 0)} of approved budget spent`,
        summary: `${fmtInr(budget.spent)} net posted spend against ${fmtInr(budget.budget)}; ${fmtInr(budget.remaining ?? 0)} remaining. Includes ${budget.credit_rows} vendor credit(s) totalling ${fmtInr(budget.credits_total)}.`,
        evidence: [{ label: "Spent (net)", value: fmtInr(budget.spent) }, { label: "Remaining", value: fmtInr(budget.remaining ?? 0) }, { label: "Vendor credits", value: fmtInr(budget.credits_total) }],
        why: "Net posted spend including credits, against the effective target version's budget.",
        expected: "—", risk: "Budget remaining after the campaign window cannot buy attendance for this event.",
        next_action: "Carry the cost benchmarks forward into the next festival plan.",
      });
    }
  }

  // 3. Efficiency: worst and best cost per verified attendee (or per registration pre-event)
  const costKey: keyof CampaignMetrics = preEvent ? "cost_per_registration" : "cost_per_attendee";
  const benchmark = preEvent ? tot.cost_per_registration : tot.cost_per_attendee;
  const withCost = active.filter((c) => c[costKey] != null && c.spend > 0);
  if (withCost.length >= 2 && benchmark) {
    const sorted = [...withCost].sort((a, b) => (b[costKey] as number) - (a[costKey] as number));
    const worst = sorted[0], best = sorted[sorted.length - 1];
    const unit = preEvent ? "registration" : "verified attendee";
    const wv = worst[costKey] as number;
    if (wv > benchmark * 1.3) {
      out.push({
        id: `efficiency-worst-${worst.campaign_id}`, kind: "efficiency", severity: wv > benchmark * 2 ? "critical" : "warning", campaign_id: worst.campaign_id,
        title: `${worst.campaign_name} costs ${fmtInr(wv)} per ${unit}`,
        summary: `${(wv / benchmark).toFixed(1)}× the campaign-attributed average of ${fmtInr(benchmark)}. It took ${fmtPct(worst.spend / Math.max(1, tot.spend))} of spend for ${fmtPct((preEvent ? worst.registrants : worst.attendees) / Math.max(1, preEvent ? tot.registrants : tot.attendees))} of attributed ${preEvent ? "registrants" : "attendees"}.`,
        evidence: [
          { label: "Spend (net)", value: fmtInr(worst.spend) }, { label: "Attributed registrants", value: fmtInt(worst.registrants) },
          { label: "Attributed verified attendees", value: fmtInt(worst.attendees) }, { label: `Cost per ${unit}`, value: fmtInr(wv) },
          { label: "Registration → attendance", value: worst.registration_to_attendance != null ? fmtPct(worst.registration_to_attendance) : "—" },
        ],
        why: "Cost per outcome = net spend ÷ distinct attributed people. Attribution is a recorded source, not causal lift.",
        expected: `Moving ₹10,000 from here to ${best.campaign_name} would buy ~${fmtInt(10000 / (best[costKey] as number) - 10000 / wv)} more ${unit}s, if ${best.campaign_name}'s average cost held at the margin.`,
        risk: "Marginal cost rises as channels scale; this channel may also create awareness that other channels convert.",
        next_action: `Cut or restructure ${worst.campaign_name} spend; test performance-based terms before renewing.`,
        task: { title: `Review ${worst.campaign_name} spend efficiency`, description: `${worst.campaign_name}: ${fmtInr(wv)} per ${unit} vs ${fmtInr(benchmark)} average (snapshot ${asOf}). Propose a cut or restructure.`, owner_id: worst.owner_id, priority: "high", campaign_id: worst.campaign_id },
      });
    }
    const bv = best[costKey] as number;
    if (bv < benchmark * 0.8) {
      out.push({
        id: `opportunity-best-${best.campaign_id}`, kind: "opportunity", severity: "positive", campaign_id: best.campaign_id,
        title: `${best.campaign_name} is the most efficient at ${fmtInr(bv)} per ${unit}`,
        summary: `${fmtPct(1 - bv / benchmark)} below the campaign-attributed average of ${fmtInr(benchmark)}, with ${fmtInt(preEvent ? best.registrants : best.attendees)} attributed ${preEvent ? "registrants" : "verified attendees"}.`,
        evidence: [
          { label: "Spend (net)", value: fmtInr(best.spend) }, { label: "Attributed registrants", value: fmtInt(best.registrants) },
          { label: "Attributed verified attendees", value: fmtInt(best.attendees) },
          { label: "Registration → attendance", value: best.registration_to_attendance != null ? fmtPct(best.registration_to_attendance) : "—" },
        ],
        why: "Lowest cost per attributed outcome among campaigns with spend.",
        expected: "Scaling should keep cost per outcome below average until saturation; test with a capped increment first.",
        risk: "Small channels can saturate quickly; average cost is not marginal cost.",
        next_action: `Test a capped budget increase for ${best.campaign_name} and watch cost per ${unit} weekly.`,
        task: { title: `Scale test: increase ${best.campaign_name} budget`, description: `${best.campaign_name} is at ${fmtInr(bv)} per ${unit} vs ${fmtInr(benchmark)} average (snapshot ${asOf}).`, owner_id: best.owner_id, priority: "medium", campaign_id: best.campaign_id },
      });
    }
  }

  // 4. Weak attendance conversion (only once attendance exists)
  if (!preEvent && tot.registration_to_attendance) {
    for (const c of active) {
      if (c.registration_to_attendance != null && c.registrants >= 30 && c.registration_to_attendance < tot.registration_to_attendance - 0.1) {
        out.push({
          id: `conversion-attendance-${c.campaign_id}`, kind: "conversion", severity: c.registration_to_attendance < tot.registration_to_attendance - 0.2 ? "warning" : "info", campaign_id: c.campaign_id,
          title: `${c.campaign_name}: strong acquisition, weak attendance`,
          summary: `${fmtPct(c.registration_to_attendance)} of ${fmtInt(c.registrants)} attributed registrants were verified at the gate vs ${fmtPct(tot.registration_to_attendance)} across campaigns.`,
          evidence: [
            { label: "Attributed registrants", value: fmtInt(c.registrants) }, { label: "Attributed verified attendees", value: fmtInt(c.attendees) },
            { label: "Cancelled (latest status)", value: fmtInt(c.cancelled) }, { label: "Campaign average", value: fmtPct(tot.registration_to_attendance) },
          ],
          why: "Registration → attendance = attributed verified attendees ÷ attributed registrants (both distinct people).",
          expected: `Reaching the average would add ~${fmtInt(c.registrants * (tot.registration_to_attendance - c.registration_to_attendance))} attendees from the same registrants.`,
          risk: "The data does not show why people stayed home; audience intent, distance or timing are possible but unproven.",
          next_action: "Add reminder and confirmation sequences for this channel's registrants; test group or friend-based incentives.",
          task: { title: `Add confirmation reminders for ${c.campaign_name} registrants`, description: `Show-up ${fmtPct(c.registration_to_attendance)} vs ${fmtPct(tot.registration_to_attendance)} average (snapshot ${asOf}).`, owner_id: c.owner_id, priority: "medium", campaign_id: c.campaign_id },
        });
      }
    }
  }

  // 5. High clicks, low progression
  const clicky = active.filter((c) => c.clicks >= 500 && c.click_to_start != null);
  if (clicky.length >= 3 && tot.click_to_start) {
    const lowest = [...clicky].sort((a, b) => (a.click_to_start as number) - (b.click_to_start as number))[0];
    if ((lowest.click_to_start as number) < tot.click_to_start * 0.75) {
      out.push({
        id: `conversion-clicks-${lowest.campaign_id}`, kind: "conversion", severity: "warning", campaign_id: lowest.campaign_id,
        title: `${lowest.campaign_name}: high clicks, low registration progression`,
        summary: `${fmtInt(lowest.clicks)} clicks produced ${fmtInt(lowest.registration_starts)} anonymous registration starts (${fmtPct(lowest.click_to_start as number)}) vs ${fmtPct(tot.click_to_start)} overall.`,
        evidence: [
          { label: "Clicks (events)", value: fmtInt(lowest.clicks) }, { label: "Landing sessions (events)", value: fmtInt(lowest.sessions) },
          { label: "Registration starts (events)", value: fmtInt(lowest.registration_starts) },
          { label: "Identified starters → registrants", value: lowest.starter_to_registrant != null ? fmtPct(lowest.starter_to_registrant) : "—" },
        ],
        why: "Click → start compares anonymous event counts; it signals landing-page or intent mismatch, not a people-level rate.",
        expected: `Matching the overall rate would yield ~${fmtInt(lowest.clicks * tot.click_to_start - lowest.registration_starts)} more form starts.`,
        risk: "Event counts include repeat clicks; the true people-level gap may be smaller.",
        next_action: "A/B test a channel-specific landing page and tighter targeting.",
        task: { title: `A/B test landing page for ${lowest.campaign_name} traffic`, description: `Click → start ${fmtPct(lowest.click_to_start as number)} vs ${fmtPct(tot.click_to_start)} overall (snapshot ${asOf}).`, owner_id: lowest.owner_id, priority: "medium", campaign_id: lowest.campaign_id },
      });
    }
  }

  // 6. Momentum: declining week-over-week registrations (pre-event, live campaigns)
  if (preEvent) {
    for (const c of recent) {
      const p = prior.find((x) => x.campaign_id === c.campaign_id);
      if (!p || p.registrants < 10) continue;
      const change = (c.registrants - p.registrants) / p.registrants;
      if (change <= -0.3) out.push({
        id: `momentum-${c.campaign_id}`, kind: "momentum", severity: "warning", campaign_id: c.campaign_id,
        title: `${c.campaign_name} registrations down ${fmtPct(-change)} week over week`,
        summary: `${fmtInt(c.registrants)} attributed registrants in the last 7 days vs ${fmtInt(p.registrants)} the week before.`,
        evidence: [{ label: "Last 7 days", value: fmtInt(c.registrants) }, { label: "Previous 7 days", value: fmtInt(p.registrants) }, { label: "Spend last 7 days", value: fmtInr(c.spend) }],
        why: "Week-over-week comparison of distinct attributed registrants.", expected: "—",
        risk: "Weekly counts are noisy for small channels.", next_action: "Check creative fatigue and audience saturation; refresh messaging.",
        task: { title: `Investigate ${c.campaign_name} registration decline`, description: `${fmtInt(c.registrants)} vs ${fmtInt(p.registrants)} registrants week over week (snapshot ${asOf}).`, owner_id: c.owner_id, priority: "medium", campaign_id: c.campaign_id },
      });
      else if (change >= 0.5 && c.registrants >= 15) out.push({
        id: `momentum-up-${c.campaign_id}`, kind: "momentum", severity: "positive", campaign_id: c.campaign_id,
        title: `${c.campaign_name} registrations up ${fmtPct(change)} week over week`,
        summary: `${fmtInt(c.registrants)} attributed registrants in the last 7 days vs ${fmtInt(p.registrants)} the week before.`,
        evidence: [{ label: "Last 7 days", value: fmtInt(c.registrants) }, { label: "Previous 7 days", value: fmtInt(p.registrants) }],
        why: "Outperforming its own recent baseline.", expected: "—", risk: "Short-term spikes can reverse.", next_action: "Protect what changed; document it for other channels.",
      });
    }
  }

  // 7. Campaign budget limits
  for (const c of camps) if (c.budget_inr && c.budget_used != null && c.budget_used >= 0.85) out.push({
    id: `budget-limit-${c.campaign_id}`, kind: "budget", severity: c.budget_used >= 1 ? "critical" : "warning", campaign_id: c.campaign_id,
    title: `${c.campaign_name} at ${fmtPct(c.budget_used)} of its allocation`,
    summary: `${fmtInr(c.spend)} spent of ${fmtInr(c.budget_inr)} allocated.`,
    evidence: [{ label: "Spend (net)", value: fmtInr(c.spend) }, { label: "Allocation", value: fmtInr(c.budget_inr) }],
    why: "Spend ÷ app-entered campaign allocation.", expected: "—", risk: "Overspend reduces budget for more efficient channels.",
    next_action: c.budget_used >= 1 ? "Pause spend or approve a reallocation." : "Decide now whether to extend or cap this allocation.",
    task: { title: `Decide on ${c.campaign_name} budget cap`, description: `${fmtPct(c.budget_used)} of allocation used (snapshot ${asOf}).`, owner_id: c.owner_id, priority: "high", campaign_id: c.campaign_id },
  });

  // 8. Funnel bottleneck
  if (funnel.bottleneck) {
    const b = funnel.bottleneck;
    out.push({
      id: "funnel-bottleneck", kind: "conversion", severity: "info",
      title: `Largest people-level drop-off: ${b.label.split(" (")[0]}`,
      summary: `${fmtInt(b.denominator - b.numerator)} people did not progress (${fmtPct(b.rate ?? 0)} conversion: ${fmtInt(b.numerator)} of ${fmtInt(b.denominator)}).`,
      evidence: funnel.steps.slice(3).map((s) => ({ label: s.label.split(" (")[0], value: `${fmtInt(s.numerator)} / ${fmtInt(s.denominator)} = ${s.rate != null ? fmtPct(s.rate) : "—"}` })),
      why: "Compares absolute people lost between people-level stages (anonymous stages are excluded because they are not people).",
      expected: "A 5-point improvement here moves the most people.", risk: "Stages are not independent; improving one may change the mix of the next.",
      next_action: b.to === "attendees" ? "Prioritise confirmation, reminders and group attendance mechanics." : "Prioritise registration completion: shorter form, follow-up for identified non-registrants.",
    });
  }

  // 9. Data quality
  const dupTotal = dq.lastImport ? Object.values(dq.lastImport.duplicates ?? {}).reduce((a, d) => a + (d.identical ?? 0) + (d.conflicting ?? 0), 0) : 0;
  out.push({
    id: "data-quality", kind: "data_quality", severity: "info",
    title: "Data quality handled in these numbers",
    summary: `${fmtInt(dupTotal)} repeated source rows collapsed at import; ${fmtInt(dq.checkins.repeat_admissions)} repeat admissions counted once; ${fmtInt(dq.checkins.denied + dq.checkins.pending_or_unverified)} denied/pending/unverified check-ins excluded; ${fmtInt(dq.checkins.walkin_attendees)} verified walk-ins have no campaign.`,
    evidence: [
      { label: "Duplicate source IDs collapsed", value: fmtInt(dupTotal) },
      { label: "Non-external admissions excluded", value: fmtInt(dq.checkins.non_external_admitted) },
      { label: "Vendor credits (net negative)", value: `${dq.spend.credit_rows} rows, ${fmtInr(dq.spend.credit_total)}` },
      { label: "Campaigns without an allocation", value: String(dq.campaigns.without_budget) },
    ],
    why: "Rules from the dataset's field guide, applied consistently across every page.",
    expected: "—", risk: "Walk-ins without a campaign have unknown acquisition cost, not zero cost.",
    next_action: dq.campaigns.without_budget ? "Set campaign allocations so budget-limit alerts can fire." : "No action needed.",
  });

  // 10. Experiments and execution (current-day operations, not historical)
  const sql = getSql();
  const [overdue] = await sql<{ n: number; titles: string[] }[]>`
    select count(*)::int as n, coalesce(array_agg(title order by due_date) filter (where title is not null), '{}') as titles
    from tasks where status <> 'completed' and due_date < ${todayIST()}::date`;
  if (overdue.n > 0) out.push({
    id: "tasks-overdue", kind: "execution", severity: "warning", title: `${overdue.n} task${overdue.n > 1 ? "s" : ""} overdue`,
    summary: overdue.titles.slice(0, 3).join(" · "), evidence: [{ label: "Overdue tasks", value: String(overdue.n) }],
    why: "Open tasks with a deadline before today.", expected: "—", risk: "Execution delay erodes the time left to test ideas.", next_action: "Re-plan or reassign overdue tasks.",
  });
  for (const e of exps.filter((x) => ["approved", "running"].includes(x.status))) {
    if (e.open_task_count === 0) out.push({
      id: `exp-no-tasks-${e.id}`, kind: "experiment", severity: "info", experiment_id: e.id,
      title: `${e.title} is ${e.status} with no open tasks`,
      summary: "Approved strategy without execution work attached.", evidence: [{ label: "Linked tasks", value: String(e.task_count) }],
      why: "Approved or running experiments should have owners and next steps.", expected: "—", risk: "The test may not launch on time.",
      next_action: "Convert the experiment into tasks.",
      task: { title: `Kick off: ${e.title}`, description: e.test_design ?? "", owner_id: e.owner_id, priority: "high", experiment_id: e.id, campaign_id: e.linked_campaign_id },
    });
    if (e.status === "running") {
      const perf = await getExperimentPerformance(e.id, asOf);
      if (perf && (perf.verdict === "below_failure" || perf.verdict === "meeting_success")) out.push({
        id: `exp-verdict-${e.id}`, kind: "experiment", severity: perf.verdict === "below_failure" ? "critical" : "positive", experiment_id: e.id,
        title: `${e.title}: ${perf.verdict_text}`, summary: `${e.primary_kpi}: ${perf.window.kpi_value?.toFixed(2)}`,
        evidence: [{ label: "Success threshold", value: String(e.success_value) }, { label: "Failure threshold", value: String(e.failure_value) }],
        why: "Experiment KPI measured on the linked campaign inside the experiment window.", expected: "—", risk: "Small samples early in a test are noisy.",
        next_action: perf.verdict === "below_failure" ? "Stop or change the experiment per its failure rule." : "Scale per the success rule.",
      });
    }
  }

  return out.sort((a, b) => SEV[a.severity] - SEV[b.severity]);
}
