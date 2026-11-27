/** Pure: turn an experiment into a suggested execution plan (used by UI and API). */
export type ExpLite = { id: string; title: string; owner_id: string | null; linked_campaign_id: string | null; start_date: string | null; end_date: string | null; test_design: string | null; primary_kpi: string | null; success_threshold: string | null; failure_threshold: string | null; resources: string | null };
export type TaskTemplate = { key: string; title: string; description: string; priority: "low" | "medium" | "high" | "urgent"; due_date: string };

const add = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function experimentTaskTemplates(e: ExpLite, today: string): TaskTemplate[] {
  const start = e.start_date && e.start_date > today ? e.start_date : today;
  const end = e.end_date && e.end_date > start ? e.end_date : add(start, 21);
  const span = Math.max(7, Math.round((Date.parse(end) - Date.parse(start)) / 864e5));
  const mid = add(start, Math.round(span / 2));
  return [
    { key: "brief", title: `Brief owners and lock resources — ${e.title}`, description: `Confirm owner, budget and resources before launch.\nResources: ${e.resources ?? "—"}`, priority: "high", due_date: add(start, -3) > today ? add(start, -3) : add(today, 1) },
    { key: "design", title: `Set up test design and holdout — ${e.title}`, description: e.test_design ?? "Define the control or holdout and how the KPI will be measured.", priority: "high", due_date: start },
    { key: "tracking", title: `Instrument KPI tracking — ${e.title}`, description: `Primary KPI: ${e.primary_kpi ?? "—"}. Log daily activity and spend against the linked campaign so RALLY can monitor the window.`, priority: "medium", due_date: add(start, 2) },
    { key: "midpoint", title: `Mid-test review vs thresholds — ${e.title}`, description: `Success: ${e.success_threshold ?? "—"}\nFailure: ${e.failure_threshold ?? "—"}\nDecide whether to continue, change or stop.`, priority: "medium", due_date: mid },
    { key: "decision", title: `Scale / change / stop decision — ${e.title}`, description: "Record the decision and update the experiment status and campaign budget.", priority: "high", due_date: end },
  ];
}
