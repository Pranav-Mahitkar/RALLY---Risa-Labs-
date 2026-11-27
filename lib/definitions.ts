/** Metric definitions shown in the app. Each formula matches lib/analytics/metrics.ts exactly. */
export const METRIC_DEFINITIONS: { metric: string; formula: string; kind: "people" | "anonymous" | "money" | "rate" | "attributed" }[] = [
  { metric: "Identified external people", formula: "count(distinct person_id) where person_type = 'external' and first_seen_at < cutoff", kind: "people" },
  { metric: "Registrations (registrants)", formula: "count(distinct person_id) over registrations with registered_at < cutoff, joined to external people. Any latest status.", kind: "people" },
  { metric: "Confirmed / active registrants", formula: "distinct external people whose latest status (max effective_at, then history_id, before cutoff) is 'confirmed' / is not 'cancelled'", kind: "people" },
  { metric: "Verified external attendees", formula: "count(distinct person_id) over check-ins with result = 'admitted' and verification = 'verified' and occurred_at < cutoff, person_type = 'external'", kind: "people" },
  { metric: "Walk-in attendees", formula: "verified external attendees with no registration before cutoff", kind: "people" },
  { metric: "Marketing spend (net)", formula: "sum(marketing_spend_inr) where activity_date <= snapshot date. Credits are negative; drafts are absent from the source.", kind: "money" },
  { metric: "Remaining budget", formula: "effective target version marketing_budget_inr − net spend", kind: "money" },
  { metric: "Impressions / clicks / sessions / registration starts", formula: "sum of daily event counts where activity_date <= snapshot date (anonymous, not people)", kind: "anonymous" },
  { metric: "Reported reach (summed)", formula: "sum of daily platform reach. Not unique people: cross-day overlap is unknown.", kind: "anonymous" },
  { metric: "Identified → registered", formula: "registrants ÷ identified external people", kind: "rate" },
  { metric: "Registered → verified attendance", formula: "registrants with a verified admission ÷ registrants (walk-ins excluded from the numerator)", kind: "rate" },
  { metric: "Campaign identified people", formula: "external people with first_campaign_id = campaign (first-touch attribution)", kind: "attributed" },
  { metric: "Campaign registrants", formula: "distinct external registrants with registrations.campaign_id = campaign (recorded acquisition source)", kind: "attributed" },
  { metric: "Campaign verified attendees", formula: "distinct verified external attendees with checkins.campaign_id = campaign (recorded on the admission)", kind: "attributed" },
  { metric: "Cost per registration", formula: "campaign net spend ÷ campaign registrants (blank when there are no registrants)", kind: "money" },
  { metric: "Cost per verified attendee", formula: "campaign net spend ÷ campaign verified attendees", kind: "money" },
  { metric: "Click → registration-start", formula: "registration_starts ÷ clicks (both anonymous event counts)", kind: "rate" },
  { metric: "Identified starter → registrant", formula: "campaign registrants ÷ distinct identified people with a registration_start interaction in that campaign", kind: "rate" },
  { metric: "Linear pacing (assumption)", formula: "goal × (days since history start ÷ days from history start to event start). Spend pacing runs to the planned campaign end.", kind: "rate" },
];

export const RULES = {
  snapshot: [
    "A selected date means the end of that day in Asia/Kolkata: timestamped records count when timestamp < (date + 1 day) 00:00 +05:30.",
    "Daily marketing aggregates count when activity_date ≤ the selected date (they are available at the end of their day).",
    "Targets: the latest target version with effective_at before the cutoff applies.",
    "Registration status: per registration_id, the latest history version before the cutoff (ties broken by history_id). A new status version updates the same registration and person.",
    "No later registration, cancellation, check-in or spend can appear in an earlier snapshot. Tasks and experiments are present-day operations and are not snapshotted.",
  ],
  dedup: [
    "Exact repeated source IDs (activity_id, history_id, event_id …) are import-retry copies. They are collapsed to one row at import and reported in the import log.",
    "A repeated ID with different content would be reported as an error and the first occurrence kept (none occur in the supplied workbook).",
    "People are identified by person_id, never by name. Names repeat across different people.",
    "Multiple admission events for one person count as one verified attendee.",
  ],
  attribution: [
    "Campaign attribution is the recorded source relationship in the data, not proof of incremental causal impact.",
    "Identified people use first touch (people.first_campaign_id). Registrants use the registration's campaign_id. Attendees use the check-in's campaign_id. In the supplied data, a registrant's check-in source always matches their registration source.",
    "Walk-ins and event-access identities have no campaign. Their acquisition cost is unknown, not zero.",
    "Summed reach and email opens are never treated as unique people or as evidence of attendance.",
  ],
};
