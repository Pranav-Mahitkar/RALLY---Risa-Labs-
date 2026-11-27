import { getSql } from "../db";
import { getCoreCounts, getFunnelMetrics, ratio } from "./metrics";
import { getEventMeta, makeSnapshot } from "./snapshot";
import { listExperiments, rankExperiments } from "./experiments";

/**
 * Forward-looking festival model. Three layers are kept separate everywhere:
 *   observed   — computed from the imported CampusFest 2025 records (benchmark)
 *   assumption — entered by the user in Data & Assumptions (scenario table)
 *   projection — the arithmetic below, combining the two
 */

export type Audience = { key: string; name: string; size_assumption: number | null; size_basis: string; why: string; channels: string[]; priority: number };
export type CitySource = { fact: string; title: string; url: string };

export type Scenario = {
  workspace_name: string;
  presenter_name: string;
  city: string;
  festival_name: string;
  festival_start: string | null;
  festival_end: string | null;
  venue_capacity_unique: number | null;
  base_budget_inr: number;
  stretch_budget_inr: number | null;
  cpr_override_inr: number | null;
  show_rate_override: number | null;
  walkin_uplift_override: number | null;
  identified_to_reg_override: number | null;
  stretch_show_rate_uplift_pp: number;
  audiences: Audience[];
  city_sources: CitySource[];
  updated_at: string;
};

export async function getScenario(): Promise<Scenario | null> {
  const sql = getSql();
  const rows = await sql<Scenario[]>`
    select workspace_name, presenter_name, city, festival_name, festival_start::text, festival_end::text, venue_capacity_unique,
      base_budget_inr::float8 as base_budget_inr, stretch_budget_inr::float8 as stretch_budget_inr,
      cpr_override_inr::float8 as cpr_override_inr, show_rate_override::float8 as show_rate_override,
      walkin_uplift_override::float8 as walkin_uplift_override, identified_to_reg_override::float8 as identified_to_reg_override,
      stretch_show_rate_uplift_pp::float8 as stretch_show_rate_uplift_pp, audiences, city_sources, updated_at::text
    from scenario where id = 1`;
  return rows[0] ?? null;
}

export type Benchmark = {
  asOf: string;
  label: string;
  spend: number;
  identified: number;
  registrants: number;
  registered_attendees: number;
  walkin_attendees: number;
  attendees: number;
  impressions: number;
  clicks: number;
  sessions: number;
  cost_per_registration: number | null;
  cost_per_attendee: number | null;
  show_rate: number | null;
  walkin_uplift: number | null;
  identified_to_reg: number | null;
  impressions_per_registrant: number | null;
  clicks_per_registrant: number | null;
  sessions_per_registrant: number | null;
};

/** Full-festival benchmark = state at the end of the historical dataset (always, regardless of the selected snapshot). */
export async function getBenchmark(): Promise<Benchmark | null> {
  const meta = await getEventMeta();
  if (!meta) return null;
  const asOf = meta.history_end;
  const [c, f] = await Promise.all([getCoreCounts(makeSnapshot(asOf)), getFunnelMetrics(asOf)]);
  const imp = f.anonymous.find((s) => s.key === "impressions")!.value;
  const clk = f.anonymous.find((s) => s.key === "clicks")!.value;
  const ses = f.anonymous.find((s) => s.key === "sessions")!.value;
  return {
    asOf, label: `${meta.event_name} full history (end of ${asOf} IST)`,
    spend: c.spend, identified: c.identified, registrants: c.registrants, registered_attendees: c.registered_attendees,
    walkin_attendees: c.walkin_attendees, attendees: c.attendees, impressions: imp, clicks: clk, sessions: ses,
    cost_per_registration: ratio(c.spend, c.registrants), cost_per_attendee: ratio(c.spend, c.attendees),
    show_rate: ratio(c.registered_attendees, c.registrants), walkin_uplift: ratio(c.walkin_attendees, c.registered_attendees),
    identified_to_reg: ratio(c.registrants, c.identified),
    impressions_per_registrant: ratio(imp, c.registrants), clicks_per_registrant: ratio(clk, c.registrants), sessions_per_registrant: ratio(ses, c.registrants),
  };
}

export type Param = { key: string; label: string; value: number | null; source: "observed" | "assumption"; note: string };
export type CaseResult = {
  name: string;
  budget: number;
  registrations: number;
  identified_needed: number | null;
  impressions_implied: number | null;
  clicks_implied: number | null;
  attendees_uncapped: number;
  attendees: number;
  capped: boolean;
  capacity_utilisation: number | null;
  cost_per_registration: number | null;
  cost_per_attendee: number | null;
  audience_penetration: number | null;
  steps: string[];
};
export type ScenarioForecast = {
  benchmark: Benchmark;
  scenario: Scenario;
  params: Param[];
  base: CaseResult;
  stretch: CaseResult;
  experiments_net: { registrations: number; attendees: number; budget: number; gross_attendees: number };
  sized_audience: number;
  warnings: string[];
};

const r0 = (n: number) => Math.round(n);

export function computeForecast(b: Benchmark, s: Scenario, exp: { net_registrations: number; net_attendees: number; budget: number; gross_attendees: number }): ScenarioForecast {
  const warnings: string[] = [];
  const cpr = s.cpr_override_inr ?? b.cost_per_registration ?? 0;
  const show = s.show_rate_override ?? b.show_rate ?? 0;
  const walk = s.walkin_uplift_override ?? b.walkin_uplift ?? 0;
  const idReg = s.identified_to_reg_override ?? b.identified_to_reg ?? null;
  const uplift = (s.stretch_show_rate_uplift_pp ?? 0) / 100;
  const cap = s.venue_capacity_unique;
  const sized = s.audiences.reduce((a, x) => a + (x.size_assumption ?? 0), 0);
  if (!cap) warnings.push("Venue capacity is not set. The source data has no capacity field, so projections are uncapped until you enter one.");
  if (!cpr) warnings.push("No cost per registration available — enter an override or import data.");

  const params: Param[] = [
    { key: "cpr", label: "Blended cost per registration", value: cpr, source: s.cpr_override_inr != null ? "assumption" : "observed", note: s.cpr_override_inr != null ? "User override" : "2025 net spend ÷ distinct external registrants" },
    { key: "show", label: "Registration → verified attendance", value: show, source: s.show_rate_override != null ? "assumption" : "observed", note: s.show_rate_override != null ? "User override" : "Registrants with a verified admission ÷ registrants" },
    { key: "walk", label: "Walk-in uplift on registered attendees", value: walk, source: s.walkin_uplift_override != null ? "assumption" : "observed", note: s.walkin_uplift_override != null ? "User override" : "Verified walk-ins (no registration) ÷ registered attendees" },
    { key: "idreg", label: "Identified → registered", value: idReg, source: s.identified_to_reg_override != null ? "assumption" : "observed", note: "Used to size the identified-people pipeline needed" },
    { key: "uplift", label: "Stretch show-up improvement", value: uplift, source: "assumption", note: "Percentage points added to show-up via reminders and group check-in" },
    { key: "cap", label: "Venue capacity (unique attendees)", value: cap, source: "assumption", note: cap ? "User-entered" : "Not set — no source field" },
    { key: "base_budget", label: "Base marketing budget", value: s.base_budget_inr, source: "assumption", note: "Business-as-usual channel mix at the observed cost per registration" },
  ];

  const mkCase = (name: string, budget: number, regs: number, attendeesUncapped: number, steps: string[]): CaseResult => {
    const attendees = cap ? Math.min(attendeesUncapped, cap) : attendeesUncapped;
    return {
      name, budget, registrations: r0(regs),
      identified_needed: idReg ? r0(regs / idReg) : null,
      impressions_implied: b.impressions_per_registrant ? r0(regs * b.impressions_per_registrant) : null,
      clicks_implied: b.clicks_per_registrant ? r0(regs * b.clicks_per_registrant) : null,
      attendees_uncapped: r0(attendeesUncapped), attendees: r0(attendees), capped: !!cap && attendeesUncapped > cap,
      capacity_utilisation: cap ? attendees / cap : null,
      cost_per_registration: regs ? budget / regs : null, cost_per_attendee: attendees ? budget / attendees : null,
      audience_penetration: sized ? regs / sized : null, steps,
    };
  };

  const baseRegs = cpr ? s.base_budget_inr / cpr : 0;
  const baseAtt = baseRegs * show * (1 + walk);
  const base = mkCase("Base case", s.base_budget_inr, baseRegs, baseAtt, [
    `Registrations = ₹${r0(s.base_budget_inr).toLocaleString("en-IN")} ÷ ₹${cpr.toFixed(2)} per registration = ${r0(baseRegs).toLocaleString("en-IN")}`,
    `Attendees = ${r0(baseRegs).toLocaleString("en-IN")} × ${(show * 100).toFixed(1)}% show-up × (1 + ${(walk * 100).toFixed(1)}% walk-in uplift) = ${r0(baseAtt).toLocaleString("en-IN")}`,
  ]);

  const stretchBudget = s.stretch_budget_inr ?? s.base_budget_inr + exp.budget;
  const stretchRegs = baseRegs + exp.net_registrations;
  const upliftAtt = baseRegs * uplift * (1 + walk);
  const stretchAtt = baseAtt + exp.net_attendees + upliftAtt;
  const stretch = mkCase("Stretch target", stretchBudget, stretchRegs, stretchAtt, [
    `Registrations = base ${r0(baseRegs).toLocaleString("en-IN")} + overlap-adjusted experiment registrations ${exp.net_registrations.toLocaleString("en-IN")} = ${r0(stretchRegs).toLocaleString("en-IN")}`,
    `Attendees = base ${r0(baseAtt).toLocaleString("en-IN")} + experiment attendees ${exp.net_attendees.toLocaleString("en-IN")} + show-up uplift (${r0(baseRegs).toLocaleString("en-IN")} × ${(uplift * 100).toFixed(1)}pp × ${(1 + walk).toFixed(3)}) ${r0(upliftAtt).toLocaleString("en-IN")} = ${r0(stretchAtt).toLocaleString("en-IN")}`,
    `Budget = ${s.stretch_budget_inr != null ? "user-entered stretch budget" : `base ₹${r0(s.base_budget_inr).toLocaleString("en-IN")} + funded experiment budgets ₹${r0(exp.budget).toLocaleString("en-IN")}`}`,
  ]);
  if (s.stretch_budget_inr != null && s.stretch_budget_inr < s.base_budget_inr + exp.budget)
    warnings.push(`Stretch budget (₹${r0(s.stretch_budget_inr).toLocaleString("en-IN")}) is below base budget + funded experiments (₹${r0(s.base_budget_inr + exp.budget).toLocaleString("en-IN")}).`);
  if (stretch.capped) warnings.push("Stretch attendance exceeds venue capacity — capacity, not demand, is the binding constraint.");

  return { benchmark: b, scenario: s, params, base, stretch, experiments_net: { registrations: exp.net_registrations, attendees: exp.net_attendees, budget: exp.budget, gross_attendees: exp.gross_attendees }, sized_audience: sized, warnings };
}

export async function getScenarioForecast(): Promise<ScenarioForecast | null> {
  const [b, s, exps] = await Promise.all([getBenchmark(), getScenario(), listExperiments()]);
  if (!b || !s) return null;
  const { portfolio } = rankExperiments(exps);
  return computeForecast(b, s, { net_registrations: portfolio.net_registrations, net_attendees: portfolio.net_attendees, budget: portfolio.budget, gross_attendees: portfolio.gross_attendees });
}
