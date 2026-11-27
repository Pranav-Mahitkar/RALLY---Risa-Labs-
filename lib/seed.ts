import type postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

/**
 * Seed data for the forward-looking festival scenario and the five starting
 * strategy hypotheses. Everything seeded here is an ASSUMPTION or a PLAN, not a
 * source fact. Estimates reference the historical channel benchmarks, which the
 * app recomputes live from the imported data (see Experiments → Evidence).
 * Seeding is idempotent: existing rows (matched by slug / id) are left alone so
 * user edits survive re-seeding.
 */

export const CITY_SOURCES = [
  {
    fact: "Bengaluru Urban had 1,106 colleges in AISHE 2021-22 — the most of any district in India (Jaipur was next with 703).",
    title: "AISHE 2021-22 coverage, Free Press Journal",
    url: "https://www.freepressjournal.in/amp/education/aishe-report-uttar-pradesh-leads-nation-in-college-density-maharashtra-and-karnataka-follow",
  },
  {
    fact: "Bengaluru Urban has topped the AISHE district list for colleges in successive surveys (1,009 colleges in AISHE 2019-20).",
    title: "Karnataka tops in access to higher education, Deccan Herald",
    url: "https://www.deccanherald.com/india/karnataka/karnataka-tops-in-access-to-higher-education-996158.html",
  },
  {
    fact: "Karnataka has the highest college density in India: 66 colleges per lakh population (AISHE 2021-22).",
    title: "UP has the highest number of colleges in India, says AISHE report, Business Today",
    url: "https://www.businesstoday.in/education/story/uttar-pradesh-has-the-highest-number-of-colleges-in-india-says-aishe-report-415033-2024-01-27",
  },
  {
    fact: "Karnataka DES estimates Bengaluru's 2025 population at 1.31 crore (GBA plus non-GBA Bengaluru Urban).",
    title: "Survey: over 2L GBA households enumerated in native places, Deccan Herald",
    url: "https://www.deccanherald.com/amp/story/india%2Fkarnataka%2Fsurvey-over-2l-gba-households-enumerated-in-native-places-3785404",
  },
  {
    fact: "Namma Metro had 96.1 km of operational lines and 83 stations by August 2025, with daily ridership above one million — but Bengaluru also ranked the world's second most congested city in TomTom's 2025 index (an attendance risk).",
    title: "12.8 Mn vehicles, 1 metro network, Outlook Business",
    url: "https://www.outlookbusiness.com/economy-and-policy/128-mn-vehicles-1-metro-network-inside-bengalurus-mobility-challenge",
  },
];

export const DEFAULT_AUDIENCES = [
  {
    key: "partner_colleges",
    name: "Students at partner colleges (clubs and departments)",
    size_assumption: 60000,
    size_basis: "Assumption: 40 partner colleges × ~1,500 reachable students each. Context: Bengaluru Urban has 1,106 colleges (AISHE 2021-22).",
    why: "Historically the highest show-up channel (College Partnerships); groups travel together, which protects attendance.",
    channels: ["C04", "C01"],
    priority: 1,
  },
  {
    key: "referral_network",
    name: "Friends of already-registered students",
    size_assumption: 8400,
    size_basis: "Assumption: ~2,800 historical external registrants × 3 invitable friends each.",
    why: "Lowest historical cost per registration among paid channels; invited friends arrive with a committed peer.",
    channels: ["C05"],
    priority: 1,
  },
  {
    key: "ambassador_campuses",
    name: "Students at non-partner campuses reached by ambassadors",
    size_assumption: 45000,
    size_basis: "Assumption: 30 additional campuses × ~1,500 reachable students each.",
    why: "Ambassadors combine reach with a strong historical show-up rate; extends partner-college depth to new campuses.",
    channels: ["C01"],
    priority: 2,
  },
  {
    key: "info_seekers",
    name: "Active information-seekers (search and community groups)",
    size_assumption: null,
    size_basis: "Not sized: demand-capture audience; volume follows awareness created elsewhere.",
    why: "Cheap to serve; keep pages and community answers sharp rather than buying volume.",
    channels: ["C06", "C07"],
    priority: 3,
  },
  {
    key: "broad_social",
    name: "Broad social audiences (paid social and creators)",
    size_assumption: null,
    size_basis: "Not sized: platform reach is not unique people.",
    why: "Deprioritised: historically the weakest registration-to-attendance conversion and highest cost per verified attendee.",
    channels: ["C02", "C03"],
    priority: 4,
  },
];

const EXPERIMENTS = [
  {
    slug: "referral-sprint",
    critical_variable: "Share of confirmed registrants who send an invite, and the show-up rate of invited friends", corrective_action: "Low invites: move the invite prompt to the confirmation screen and WhatsApp share. Low show-up: reward pairs admitted together. Stop at ≥ ₹150 per verified attendee after week 1 and move the budget to partnerships.",
    title: "Student-to-Student Referral Sprint",
    linked: "C05", channels: ["C05"],
    description: "A three-week referral sprint: every confirmed registrant gets a personal invite link; both sides unlock priority entry when the invited friend is admitted at the gate (verified attendance, not sign-ups).",
    rationale: "Student Referrals posted the lowest cost per registration among paid channels and a high registration-to-attendance rate in CampusFest 2025. Rewarding verified admission instead of sign-ups aligns the incentive with the attendance goal.",
    impact: 8, confidence: 8, ease: 8,
    impact_note: "Scales with the registrant base, and invited friends attend in pairs.",
    confidence_note: "Strongest historical cost efficiency and show-up rate among paid channels.",
    ease_note: "Needs invite links plus a gate-side reward check; no new partners.",
    regs: 450, att: 330, overlap: 15,
    basis: "Assumption: 16% of ~2,800 registrants invite at least one friend who registers (~450). Attendance at 73%, below the historical referral rate, to allow for dilution.",
    budget: 30000, resources: "1 growth PM (0.5 FTE), referral-link tooling, gate reward check with ops",
    timeline: "Weeks 6–3 before the festival (3-week sprint)", start: "2027-01-25", end: "2027-02-14", owner: "T06",
    test_design: "Staggered rollout: week 1 to 50% of confirmed registrants (randomly assigned), compare invite conversion and verified admissions against the holdout before opening to everyone.",
    primary_kpi: "Cost per verified attendee from referred registrants", kpi_metric: "cost_per_verified_attendee", dir: "lower", success: 90, failure: 150,
    secondary: ["Invites sent per confirmed registrant", "Invite → registration rate", "Referred registrant show-up rate"],
    risks: "Incentive gaming (self-referrals with alternate identities); invite fatigue; reward cost if verification is weak.",
    success_t: "≤ ₹90 per verified attendee and ≥ 0.15 registered friends per confirmed registrant by week 2",
    failure_t: "≥ ₹150 per verified attendee or < 0.05 registered friends per confirmed registrant after week 1",
    status: "approved", decision: "double_down",
  },
  {
    slug: "college-partnerships",
    critical_variable: "Partner sign-up speed and group confirmation rate 7 days before the festival", corrective_action: "Slow sign-ups: recruit through ambassadors and department cultural secretaries. Group confirmation < 70%: add group-lead reminders and a reserved entry lane. After week 7, stop adding partners and deepen existing ones.",
    title: "College Club and Department Partnerships",
    linked: "C04", channels: ["C04"],
    description: "Sign 40 Bengaluru college clubs and departments to group-registration packs: a club lead registers a group, gets a group check-in lane, and earns a co-branded stage slot when 80% of the group is admitted.",
    rationale: "College Partnerships had the highest historical registration-to-attendance rate and a low cost per verified attendee. Groups that commit together show up together, and Bengaluru Urban has more colleges than any other district.",
    impact: 8, confidence: 7, ease: 6,
    impact_note: "Each signed club brings a committed group, with depth across 1,106 colleges.",
    confidence_note: "Best historical show-up rate, but partner sign-up speed is untested at 40 colleges.",
    ease_note: "Partner outreach and agreements take weeks; needs a dedicated owner.",
    regs: 400, att: 320, overlap: 20,
    basis: "Assumption: 40 clubs × 10 registrants each. Attendance at 80%, below the historical partnership rate, because new partners are less warm.",
    budget: 40000, resources: "1 partnerships lead (full-time), co-branding kit, group check-in lane at the venue",
    timeline: "Weeks 10–2 before the festival", start: "2026-12-28", end: "2027-02-28", owner: "T03",
    test_design: "Pilot with 8 clubs in weeks 10–8; scale only if pilot groups reach ≥ 70% confirmation. Compare per-partner registrations and show-up rate with the 2025 partnership baseline.",
    primary_kpi: "Registration-to-verified-attendance rate of partner groups", kpi_metric: "registration_to_attendance_rate", dir: "higher", success: 0.8, failure: 0.65,
    secondary: ["Signed partners per week", "Registrants per partner", "Group confirmation rate 7 days out"],
    risks: "Partner sign-ups slip into exam season; a few large clubs dominate; group no-shows are correlated (one cancellation can remove a whole group).",
    success_t: "≥ 80% of partner registrants verified at the gate; ≥ 25 partners signed by week 6",
    failure_t: "< 65% partner show-up in the pilot, or < 10 partners signed by week 7",
    status: "approved", decision: "double_down",
  },
  {
    slug: "ambassador-expansion",
    critical_variable: "Active-ambassador rate and registrations per active ambassador", corrective_action: "Cut the bottom-quartile ambassadors after week 3 and pay rewards on admissions. Freeze new recruitment if cost per registration reaches ₹130.",
    title: "Campus Ambassador Expansion",
    linked: "C01", channels: ["C01"],
    description: "Grow the ambassador programme from the 2025 footprint to 30 additional non-partner campuses, with a tiered reward paid on verified admissions of each ambassador's registrants.",
    rationale: "Campus Ambassadors drove the second-largest number of registrations in 2025, with a strong show-up rate. Expanding to campuses without a club partner extends reach without competing for the same groups.",
    impact: 7, confidence: 7, ease: 6,
    impact_note: "New campuses add reach that partnerships do not cover.",
    confidence_note: "Solid historical efficiency; marginal ambassadors may perform below the 2025 cohort.",
    ease_note: "Recruiting and training 30+ ambassadors needs ~3 weeks of coordinator time.",
    regs: 350, att: 245, overlap: 30,
    basis: "Assumption: 30 campuses × ~12 registrants each. Attendance at 70%, below the historical ambassador rate, for newer ambassadors.",
    budget: 35000, resources: "1 ambassador coordinator, onboarding kit, weekly leaderboard",
    timeline: "Weeks 9–1 before the festival", start: "2027-01-04", end: "2027-03-12", owner: "T03",
    test_design: "Compare new-campus ambassadors with returning ambassadors on registrations per ambassador and cost per registration; cut the bottom quartile after week 3.",
    primary_kpi: "Cost per registration (ambassador channel)", kpi_metric: "cost_per_registration", dir: "lower", success: 85, failure: 130,
    secondary: ["Active ambassadors per week", "Registrations per ambassador", "Ambassador registrant show-up rate"],
    risks: "Overlap with partnership campuses; uneven ambassador quality; rewards paid on sign-ups instead of admissions inflate cost.",
    success_t: "≤ ₹85 per registration and ≥ 70% of new ambassadors active by week 3",
    failure_t: "≥ ₹130 per registration or < 40% of ambassadors active by week 3",
    status: "proposed", decision: "invest",
  },
  {
    slug: "performance-retargeting",
    critical_variable: "Incremental registrations over the holdout, not platform-attributed conversions", corrective_action: "No lift after 2 weeks: stop paid retargeting and move the remaining budget to referrals. Lift but high cost: narrow the audience to unconfirmed registrants.",
    title: "Performance Marketing and Retargeting Experiments",
    linked: "C02", channels: ["C02"],
    description: "Cut broad prospecting and move paid budget to retargeting identified people who engaged but did not register, plus reminder sequences for registrants who are still unconfirmed or waitlisted.",
    rationale: "Paid Social bought the most registrations in 2025 but at a high cost per verified attendee, with a weak show-up rate. Retargeting people already identified is a cheaper, testable way to keep the volume while fixing efficiency.",
    impact: 6, confidence: 5, ease: 8,
    impact_note: "Large identified-but-unregistered pool; impact capped by audience size.",
    confidence_note: "Historical paid efficiency is weak; retargeting lift is unproven for this event.",
    ease_note: "Platform audiences and reminder sequences can launch within days.",
    regs: 250, att: 150, overlap: 35,
    basis: "Assumption: ~700 identified non-registrants × 25% retargeting conversion (~175) plus ~75 from reduced prospecting. Attendance at 60%.",
    budget: 45000, resources: "Paid media owner (0.5 FTE), creative refresh, CRM reminder sequence",
    timeline: "Weeks 8–1 before the festival", start: "2027-01-11", end: "2027-03-12", owner: "T04",
    test_design: "Geo/audience holdout: 20% of identified non-registrants excluded from retargeting; measure incremental registrations against the holdout rather than platform-attributed conversions.",
    primary_kpi: "Cost per registration (paid channel)", kpi_metric: "cost_per_registration", dir: "lower", success: 110, failure: 160,
    secondary: ["Click → registration-start rate", "Registration-start → registration rate", "Incremental lift vs holdout"],
    risks: "Platform attribution overstates impact; retargeting pool exhausts quickly; ad fatigue.",
    success_t: "≤ ₹110 per registration with a measurable lift over the holdout",
    failure_t: "≥ ₹160 per registration or no lift over the holdout after 2 weeks",
    status: "proposed", decision: "reduce",
  },
  {
    slug: "creator-content",
    critical_variable: "Cost per verified attendee measured through unique creator codes", corrective_action: "Drop any creator above ₹300 per verified attendee after two posts. Do not renew without performance terms.",
    title: "Creator-Led Campus Content",
    linked: "C03", channels: ["C03"],
    description: "Brief student creators on festival line-up content. Rework to performance-based pay (per verified attendee via unique codes) and run only as a small, capped pilot.",
    rationale: "Creator Partners had the highest cost per verified attendee in 2025 and roughly half of its registrants attended. Content may build awareness, but the data does not support scaling it as an attendance driver.",
    impact: 5, confidence: 3, ease: 5,
    impact_note: "Awareness value is real but weakly linked to attendance.",
    confidence_note: "Worst historical cost per verified attendee and low show-up rate.",
    ease_note: "Creator contracting and briefing overhead; performance terms may be hard to negotiate.",
    regs: 150, att: 75, overlap: 40,
    basis: "Assumption: capped pilot at about 2025 creator efficiency; 50% attendance, matching history.",
    budget: 30000, resources: "Creator manager (0.25 FTE), unique code tracking",
    timeline: "Weeks 6–2 before the festival (pilot only)", start: "2027-01-25", end: "2027-02-28", owner: "T05",
    test_design: "Unique codes per creator; pay only on verified admissions; stop any creator whose cost per verified attendee exceeds ₹300 after two posts.",
    primary_kpi: "Cost per verified attendee (creator channel)", kpi_metric: "cost_per_verified_attendee", dir: "lower", success: 200, failure: 300,
    secondary: ["Code redemptions per post", "Click → registration-start rate", "Code holder show-up rate"],
    risks: "Vanity reach without attendance; brand-safety issues; creators reject performance terms.",
    success_t: "≤ ₹200 per verified attendee via codes",
    failure_t: "≥ ₹300 per verified attendee after two posts per creator",
    status: "proposed", decision: "reject",
  },
] as const;

const STARTER_TASKS = [
  { title: "Draft referral reward terms (paid on verified admission)", exp: "referral-sprint", owner: "T06", priority: "high", status: "in_progress", due: 7 },
  { title: "Shortlist 8 pilot clubs for group-registration packs", exp: "college-partnerships", owner: "T03", priority: "high", status: "todo", due: 10 },
  { title: "Build identified non-registrant audience for retargeting holdout", exp: "performance-retargeting", owner: "T04", priority: "medium", status: "backlog", due: 21 },
  { title: "Renegotiate creator contracts to performance-based terms", exp: "creator-content", owner: "T05", priority: "low", status: "blocked", due: 14 },
] as const;

export async function seedDefaults(sql: Sql) {
  const team = await sql<{ owner_id: string }[]>`select owner_id from team_members`;
  const teamIds = new Set(team.map((t) => t.owner_id));
  const camp = await sql<{ campaign_id: string }[]>`select campaign_id from campaigns`;
  const campIds = new Set(camp.map((c) => c.campaign_id));

  for (const e of EXPERIMENTS) {
    await sql`
      insert into experiments (slug, title, description, rationale, linked_campaign_id, baseline_channel_ids, impact, confidence, ease,
        impact_note, confidence_note, ease_note, est_incremental_registrations, est_incremental_attendees, overlap_pct, estimate_basis,
        budget_inr, resources, timeline, start_date, end_date, owner_id, test_design, primary_kpi, kpi_metric, kpi_direction,
        success_value, failure_value, secondary_kpis, risks, success_threshold, failure_threshold, status, decision, critical_variable, corrective_action)
      values (${e.slug}, ${e.title}, ${e.description}, ${e.rationale}, ${campIds.has(e.linked) ? e.linked : null}, ${[...e.channels]},
        ${e.impact}, ${e.confidence}, ${e.ease}, ${e.impact_note}, ${e.confidence_note}, ${e.ease_note}, ${e.regs}, ${e.att}, ${e.overlap},
        ${e.basis}, ${e.budget}, ${e.resources}, ${e.timeline}, ${e.start}::date, ${e.end}::date, ${teamIds.has(e.owner) ? e.owner : null},
        ${e.test_design}, ${e.primary_kpi}, ${e.kpi_metric}, ${e.dir}, ${e.success}, ${e.failure}, ${[...e.secondary]}, ${e.risks},
        ${e.success_t}, ${e.failure_t}, ${e.status}, ${e.decision}, ${e.critical_variable}, ${e.corrective_action})
      on conflict (slug) do update set critical_variable = coalesce(experiments.critical_variable, excluded.critical_variable),
        corrective_action = coalesce(experiments.corrective_action, excluded.corrective_action)`;
  }

  await sql`
    insert into scenario (id, city, festival_name, festival_start, festival_end, base_budget_inr, stretch_budget_inr, audiences, city_sources)
    values (1, 'Bengaluru', 'CampusFest 2027', '2027-03-13', '2027-03-14', 300000, null, ${sql.json(DEFAULT_AUDIENCES)}, ${sql.json(CITY_SOURCES)})
    on conflict (id) do nothing`;

  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from tasks`;
  if (n === 0) {
    for (const t of STARTER_TASKS) {
      const [exp] = await sql<{ id: string; linked_campaign_id: string | null }[]>`select id, linked_campaign_id from experiments where slug = ${t.exp}`;
      await sql`
        insert into tasks (title, status, priority, owner_id, due_date, campaign_id, experiment_id, created_by)
        values (${t.title}, ${t.status}, ${t.priority}, ${teamIds.has(t.owner) ? t.owner : null}, (current_date + ${t.due}::int),
                ${exp?.linked_campaign_id ?? null}, ${exp?.id ?? null}, 'system')`;
    }
  }
  await sql`insert into activity_log (actor, entity, action, summary) values ('system', 'seed', 'seed', 'Default experiments, scenario and starter tasks seeded')`;
}
