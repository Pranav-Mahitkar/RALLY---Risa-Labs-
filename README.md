# RALLY: the Growth Command Center for CampusFest

> Turn attention into attendance.

RALLY is a working growth-operations product for the **RISA Labs Growth APM assignment, Challenge A (Attendee Growth)**. It imports the supplied Attendee Dataset into Postgres. From there it measures the funnel at any historical date, ranks five growth bets, turns insights into tasks, and embeds a **Gemini AI Growth Analyst** that answers from live database tools and can create tasks only after the user confirms. It also exports the required **three-slide strategy PDF** from the same calculations.

---

## 1. Product overview

| Area | What it does |
|---|---|
| **Overview** | A "turnstile" counter of verified attendees against the goal; six KPIs with target, progress, gap, 7-day change and linear pacing; a two-band funnel (anonymous events vs distinct people); seven charts; "What needs attention?" (a rule-based insight engine); budget pacing; experiment monitor; a sortable, searchable, filterable campaign table. |
| **Campaigns** | Create and edit campaigns (React Hook Form + Zod), assign owners, set budgets, goals, status, dates, audiences and notes. Compare 2+ campaigns side by side. Each campaign has a detail page with metrics, conversion path, trend, budget use, tasks, experiments, editable daily records and an on-demand Gemini diagnosis. |
| **Experiments** | Five seeded strategy hypotheses with a visible ICE score (I × C × E), overlap-adjusted contribution, historical channel evidence (labelled *observed*), estimates (labelled *assumption*), test design, KPIs, scale and stop thresholds, critical variable, corrective action, status and investment decision. Convert any experiment into tasks. |
| **Tasks** | Board (drag-and-drop), list and deadline views. Filter by owner, campaign, experiment and priority. Overdue and due-soon tracking. Tasks created by the AI are marked. |
| **AI Growth Analyst** | Gemini with function calling over 16 read tools and 4 confirmation-gated action tools. Each answer has a structured format and a "Data used" panel listing the real backend calls. Conversations persist, follow-ups work, and refusals are honest. |
| **Data & Assumptions** | Coverage, import log (counts, collapsed duplicates, validations), source-table origins, metric definitions, snapshot, dedup and attribution rules, versioned targets, an editable scenario model, data quality, and editors for marketing rows, registrations, status changes and check-ins. |
| **Strategy Brief** | An editable name, city and festival on slide 1; an inline preview and download of an exactly-three-page PDF rendered server-side from live data. |
| **Top bar** | Global historical snapshot selector (persisted in a cookie, used by every page, API and AI tool), an always-visible *Historical simulation* badge, notifications (overdue tasks, pending AI proposals, activity), settings and profile. |

## 2. Challenge selection and reasoning

I chose **Challenge A: Attendee Growth**. The attendee data is people-level (identities, registrations with status history, verified admissions), so the product can model the full journey from reach to registration to verified attendance with honest deduplication. The sponsor workbook is still bundled and downloadable as a reference asset, but it is deliberately not loaded into the growth model.

**City: Bengaluru** (configurable in *Data & Assumptions → Scenario*). The sourced facts, all shown on slide 1 with links:

- Bengaluru Urban had **1,106 colleges** in AISHE 2021-22, the most of any district in India (Jaipur was next with 703). [Free Press Journal, AISHE 2021-22 coverage](https://www.freepressjournal.in/amp/education/aishe-report-uttar-pradesh-leads-nation-in-college-density-maharashtra-and-karnataka-follow)
- It has topped the AISHE district list in successive surveys (1,009 colleges in 2019-20). [Deccan Herald](https://www.deccanherald.com/india/karnataka/karnataka-tops-in-access-to-higher-education-996158.html)
- Karnataka has India's highest college density, at **66 colleges per lakh** population. [Business Today](https://www.businesstoday.in/education/story/uttar-pradesh-has-the-highest-number-of-colleges-in-india-says-aishe-report-415033-2024-01-27)
- The Karnataka DES puts Bengaluru's 2025 population at **1.31 crore**. [Deccan Herald](https://www.deccanherald.com/amp/story/india%2Fkarnataka%2Fsurvey-over-2l-gba-households-enumerated-in-native-places-3785404)
- Counter-evidence I kept: Namma Metro had 96.1 km and 83 stations with over a million daily riders (Aug 2025), but the city also ranked the world's second most congested in TomTom's 2025 index. That is an attendance (show-up) risk. [Outlook Business](https://www.outlookbusiness.com/economy-and-policy/128-mn-vehicles-1-metro-network-inside-bengalurus-mobility-challenge)

No other research statistics are used. Audience sizes are explicit, user-editable **assumptions** with their arithmetic shown.

## 3. Technology stack

- **Frontend:** Next.js 16 (App Router, Turbopack), React 19, TypeScript (strict), Tailwind CSS v4, Radix UI primitives in shadcn-style components (hand-written, because the shadcn CLI registry wasn't reachable from the build environment), Lucide icons, Recharts 3, React Hook Form + Zod 4.
- **Backend:** Next.js route handlers and server components; all business logic is server-side.
- **Database:** Supabase PostgreSQL, accessed from the server with [`postgres`](https://github.com/porsager/postgres) over `DATABASE_URL`. Row Level Security is enabled on every table with no policies, so the public anon key can't read anything.
- **AI:** Google Gemini via the official [`@google/genai`](https://www.npmjs.com/package/@google/genai) SDK (v3.6), server-only, with function calling. The model is set by `GEMINI_MODEL` (default `gemini-3.8-flash`, listed as a current stable Flash model on [ai.google.dev](https://ai.google.dev/gemini-api/docs/models)).
- **PDF:** `@react-pdf/renderer`, rendered in a route handler with embedded Bricolage Grotesque and IBM Plex Mono (both SIL OFL), so ₹ renders correctly.
- **Import:** `exceljs` reads the original `.xlsx`.
- **Deploy:** Vercel plus Supabase.

> **Why `DATABASE_URL` instead of supabase-js?** It keeps every calculation in server-side SQL and lets the exact same code run against a local Postgres for the automated tests. The app doesn't use Supabase Auth (single workspace; see Known limitations), so `NEXT_PUBLIC_SUPABASE_*` and `SUPABASE_SERVICE_ROLE_KEY` are listed in `.env.example` but not required.

## 4. Architecture

```
Browser (React client components)
   │  fetch / server actions — never sees GEMINI_API_KEY or DATABASE_URL
   ▼
Next.js server
   ├─ app/(app)/*            server-rendered pages (read the snapshot cookie)
   ├─ app/api/*              REST routes, Zod-validated  ──┐
   ├─ lib/repo.ts            all writes + activity log     │
   ├─ lib/analytics/*        ONE metric layer  ◄───────────┼── dashboard, campaign pages, PDF, AI tools
   │    snapshot · metrics · experiments · forecast · quality · insights
   ├─ lib/ai/*               Gemini orchestrator, tool registry, pending actions, safe calculator
   ├─ lib/import/attendee.ts XLSX → Postgres importer
   └─ lib/pdf/*              3-slide react-pdf document
   ▼
Supabase Postgres (RLS on, server-only access)
```

There are no hardcoded metric values in components. Every number comes from `lib/analytics`.

## 5. Database schema

`supabase/migrations/001_init.sql` and `002_experiment_decisions.sql`.

| Table | Key | Notes |
|---|---|---|
| `events` | `event_id` (`CF2025`) | Event sheet: dates, timezone, currency, fictional flag |
| `team_members` | `owner_id` | Built from owner IDs/names across sheets; app can add members |
| `target_versions` | `target_id` (`TV-<effective timestamp>`) | Versioned targets; `origin`, `source_snapshot`, `edited_at` |
| `campaigns` | `campaign_id` | Source fields plus app planning fields (`status`, `budget_inr`, goals, `notes`) |
| `marketing_daily` | `activity_id` | Daily anonymous counts and net spend; editable with original values preserved |
| `people` | `person_id` | Type check: external / internal / staff / test |
| `interactions` | `interaction_id` | Identified engagement events |
| `registrations` | `registration_id` | FK to people and campaigns |
| `registration_history` | `history_id` | Full-state status versions |
| `checkins` | `event_id` | result / verification / source |
| `import_runs` | uuid | Counts, duplicates, validations, errors per run |
| `experiments` | uuid (+ unique `slug`) | ICE, estimates, overlap, KPI thresholds, decision, critical variable, corrective action |
| `tasks` | uuid | Status / priority checks; links to campaign and experiment; `created_by` (user / ai / system) |
| `scenario` | singleton | Forward-looking assumptions, audiences, city sources, presenter name |
| `ai_conversations`, `ai_messages` | uuid | Chat history with the evidence (tool calls) per message |
| `ai_pending_actions` | uuid | AI proposals; executed only on confirmation |
| `activity_log` | bigserial | Every write (feeds notifications and Settings) |

Every source-backed table has `origin` (`source` / `app`) and constraints and indexes on all join and filter columns. Names are never keys.

## 6. Dataset structure

From the actual workbook (`data/source/Attendee Dataset.xlsx`, unmodified):

| Sheet | Rows read | Unique IDs | Collapsed duplicates |
|---|---:|---:|---:|
| Event | 1 | — | — |
| Targets | 2 | 2 | 0 |
| Campaigns | 7 | 7 | 0 |
| Daily Marketing | 483 | 481 | 2 (`AD-C01-0228`, `AD-C03-0213`) |
| People | 3,685 | 3,685 | 0 |
| Interest and Engagement | 11,650 | 11,650 | 0 |
| Registrations | 2,840 | 2,840 | 0 |
| Registration History | 5,911 | 5,907 | 4 |
| Check-ins | 3,390 | 3,370 | 20 (`CHK000001`–`CHK000020`) |

All repeated IDs were byte-identical copies. People prefixes: `E` (2,800 external registrants), `L` (700 external identified non-registrants), `W` (125 external walk-ins), `N` (40 internal), `S` (10 staff), `X` (10 test). Workbook datetimes are typed Excel values holding IST wall-clock time; the importer re-attaches `+05:30`.

## 7. Data sources

- **Source facts:** the supplied Attendee Dataset (synthetic, CampusFest 2025, 12–13 Apr 2025, records 15 Jan–20 Apr 2025). Treated as a historical benchmark, never as live data.
- **External research:** only the five linked city facts above.
- **Assumptions:** the scenario table and experiment estimates, always tagged *assumption* in the UI and PDF.
- **Simulated/added data:** none is generated. Any row a reviewer adds is stored with `origin = 'app'`.

## 8. Metric definitions

All defined once in `lib/analytics/metrics.ts` and shown in-app (*Data & Assumptions → Definitions*).

| Metric | Definition |
|---|---|
| Identified external people | distinct `person_id`, `person_type = 'external'`, `first_seen_at < cutoff` |
| Registrations (registrants) | distinct external `person_id` with ≥1 registration before the cutoff (any status) |
| Confirmed / active registrants | distinct people whose latest status is `confirmed` / not `cancelled` |
| Verified external attendees | distinct external `person_id` with `result='admitted' AND verification='verified'` before the cutoff |
| Walk-in attendees | verified attendees with no registration |
| Net marketing spend | Σ `marketing_spend_inr` with `activity_date ≤ date` (credits negative) |
| Campaign identified / registrants / attendees | first touch (`people.first_campaign_id`) / `registrations.campaign_id` / `checkins.campaign_id` |
| Cost per registration / per verified attendee | campaign net spend ÷ attributed registrants / attendees |

Ground truth at the dataset end (20 Apr 2025): **3,625** identified external people (goal 3,600), **2,800** registrants (goal 3,200), **2,050** verified external attendees (goal 2,200, including 125 walk-ins), **₹2,74,000** net spend against a **₹3,00,000** budget.

## 9. Deduplication methodology

1. Exact repeated source IDs are collapsed at import and listed in the import log. A repeated ID with different content would be logged as an error and the first copy kept.
2. Identity is `person_id`. Names repeat (3,685 people, 3,682 distinct names).
3. People counts use `count(distinct person_id)`, so multiple registrations, status versions or admissions never inflate them. The data has 3,250 admitted and verified external check-in events from **2,050** distinct people: 1,200 repeat admissions are counted once.
4. Denied (50), pending/unverified (30) and internal, staff or test admissions (40) are excluded from attendance.

## 10. Historical snapshot logic

- A selected date is the **end of that day in Asia/Kolkata**. Timestamped records count when `ts < (date + 1) 00:00 +05:30`. Daily aggregates count when `activity_date ≤ date`.
- Targets: the latest version effective before the cutoff (the launch plan until 15 Mar 2025 09:00 IST, then the revised plan).
- Status: the latest `(effective_at, history_id)` per registration before the cutoff.
- Verified by tests: no attendance on any date before 12 Apr 2025; adding a record dated 5 Apr changes 20 Apr but not 4 Apr.
- Tasks and experiments are present-day operations and aren't snapshotted. Their deadlines use the real date.

## 11. Detailed calculation formulas

**Funnel conversions** (numerator ÷ denominator always shown):
CTR = clicks ÷ impressions (32,070 ÷ 1,029,015 = 3.1%). Form-start rate = starts ÷ sessions (5,548 ÷ 24,645 = 22.5%). Both are anonymous event ratios. People: identified → registered = 2,800 ÷ 3,625 = **77.2%**; registered → verified = 1,925 ÷ 2,800 = **68.8%** (walk-ins excluded from the numerator).

**Campaign efficiency at the dataset end** (attributed):

| Campaign | Spend | Registrants | Verified | ₹/registration | ₹/verified | Reg → att |
|---|---:|---:|---:|---:|---:|---:|
| Student Referrals | ₹19,000 | 350 | 275 | ₹54 | ₹69 | 78.6% |
| Organic Search | ₹14,000 | 290 | 195 | ₹48 | ₹72 | 67.2% |
| College Partnerships | ₹31,000 | 450 | 385 | ₹69 | ₹81 | 85.6% |
| Community Groups | ₹16,000 | 200 | 165 | ₹80 | ₹97 | 82.5% |
| Campus Ambassadors | ₹42,000 | 520 | 390 | ₹81 | ₹108 | 75.0% |
| Paid Social | ₹93,000 | 680 | 340 | ₹137 | ₹274 | 50.0% |
| Creator Partners | ₹59,000 | 350 | 175 | ₹169 | ₹337 | 50.0% |

Spend sums to ₹2,74,000 after credits (−₹1,000 C01, −₹3,000 C02, −₹2,000 C03, −₹500 C05).

**Budget pacing:** projected total = net spend + (last-14-day spend ÷ 14) × days to the planned campaign end. Linear pacing expectation = budget × elapsed share.

**Registration pacing insight:** projected registrants = current + (registrants in the last 14 days ÷ 14) × days to the event.

**Forecast** (`lib/analytics/forecast.ts`):
- Base registrations = base budget ÷ observed CPR. ₹3,00,000 ÷ ₹97.86 = **3,066**.
- Base attendees = registrations × show-up × (1 + walk-in uplift). 3,066 × 68.75% × 1.0649 = **2,245**.
- Stretch registrations = base + Σ funded experiments' registrations × (1 − overlap). 3,066 + 1,111 = **4,177**.
- Stretch attendees = base attendees + net experiment attendees + base registrations × uplift pp × (1 + walk-in). 2,245 + 807 + 163 = **3,215** for ₹4,50,000.
- Both cases are capped at the venue capacity if one is entered.

**ICE:** score = Impact × Confidence × Ease (each 1–10; maximum 1,000). Net contribution = estimate × (1 − overlap %). Rejected ideas are excluded from the portfolio.

## 12. Growth assumptions

All are editable and shown as *assumption*: base budget ₹3,00,000 (equal to the latest approved budget); stretch budget = base + funded experiments; +5 pp stretch show-up lift (reminders, group check-in); venue capacity **not set** (there is no source field, and the app and PDF flag it); audience sizes (60,000 partner-college students = 40 × 1,500; 8,400 referral friends = 2,800 × 3; 45,000 ambassador-campus students = 30 × 1,500); experiment estimates with written arithmetic. Overrides for CPR, show-up, walk-in and identified→registered default to the observed values.

## 13. Strategy prioritization framework

| Rank | Idea | I×C×E | Net attendees (est.) | Budget | Decision |
|---:|---|---:|---:|---:|---|
| 1 | Student-to-Student Referral Sprint | 8×8×8 = 512 | +281 | ₹30,000 | Double down |
| 2 | College Club and Department Partnerships | 8×7×6 = 336 | +256 | ₹40,000 | Double down |
| 3 | Campus Ambassador Expansion | 7×7×6 = 294 | +172 | ₹35,000 | Invest |
| 4 | Performance Marketing and Retargeting | 6×5×8 = 240 | +98 | ₹45,000 | Reduce (retarget with holdout) |
| 5 | Creator-Led Campus Content | 5×3×5 = 75 | +45 | ₹30,000 | Reject (capped pay-on-admission pilot only) |

Confidence scores follow the 2025 evidence in the table above. Overlap is explicit (15–40%), so the funded portfolio's gross +1,045 attendees becomes **+807 net**. Each idea has a numeric KPI with success and failure values that the experiment monitor evaluates, using only data recorded for the linked campaign inside the experiment window. It never reports historical baselines as results.

## 14. Gemini integration and security

- `@google/genai` runs only in `lib/ai/analyst.ts`, called from `POST /api/ai/chat`. The key is read from `process.env.GEMINI_API_KEY` and has no `NEXT_PUBLIC_` prefix. The automated test confirms no key material appears in page HTML.
- If the key is missing, the API returns 503 with setup instructions and the UI shows a clear banner. There is **no mock or canned fallback**. Model, quota, network and key errors are mapped to readable messages.
- The model is configurable (`GEMINI_MODEL`). Model turns are appended verbatim, which preserves Gemini 3 thought signatures during multi-step function calling.
- `.env*` files are git-ignored, and `.env.example` is provided.

## 15. AI tool architecture

On every user message the server rebuilds context: the system prompt includes the selected snapshot and today's date, the conversation history is sent as text, and the model is told never to reuse numbers from earlier turns. It must call tools again.

- **Read tools (16):** `get_growth_snapshot`, `get_funnel_metrics`, `get_budget_performance`, `compare_campaigns`, `get_campaign_performance`, `get_underperforming_campaigns`, `get_registration_status_breakdown`, `get_trend`, `list_experiments`, `get_experiment_performance`, `list_tasks`, `get_targets`, `get_scenario_forecast`, `get_insights`, `get_data_quality_report`, `list_team_members`, plus `calculate` (a safe arithmetic parser with no `eval`). These wrap the same functions the dashboard uses.
- **Action tools (4):** `propose_task`, `propose_campaign_budget_change`, `propose_campaign_status_change`, `propose_experiment_status_change`. Each validates input, resolves names to IDs (an owner defaults to the campaign owner), and stores a row in `ai_pending_actions`. Nothing else changes.
- **Confirmation:** the user clicks **Confirm** on the preview card or replies "confirm". The server atomically claims the stored payload (never a client-supplied one), writes through `lib/repo.ts`, **re-reads the database to verify**, and only then reports success. Double confirmation can't duplicate a write. "Cancel" discards the proposal.
- **Evidence:** every assistant message stores the tool calls made (arguments, timing, a result preview). The UI renders them as "Data used".
- **Honesty:** the prompt and `get_data_quality_report` list what the data can't answer: demographics, revenue, venue capacity, unique reach, causal lift, and so on.

## 16. Setup instructions

Requirements: Node 20+ (tested on 22), a Supabase project (or any Postgres 14+), and a Gemini API key from [Google AI Studio](https://aistudio.google.com/).

```bash
npm install
cp .env.example .env.local        # fill DATABASE_URL and GEMINI_API_KEY
npm run db:setup                  # migrate + import workbook + seed experiments/scenario/tasks
npm run dev                       # http://localhost:3000
```

## 17. Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Supabase Postgres connection string (transaction pooler, port 6543, on Vercel) |
| `GEMINI_API_KEY` | for the analyst | Server-only Gemini key |
| `GEMINI_MODEL` | no | Defaults to `gemini-3.8-flash` |
| `ALLOW_DB_RESET` | no | `true` enables the guarded reset in Settings (development only) |
| `DATABASE_SSL` | no | `disable` for non-SSL hosts (localhost is detected automatically) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | no | Not used by this build (no Supabase Auth) |

## 18. Import instructions

- CLI: `npm run db:import` (or `npm run db:import -- path/to/file.xlsx`).
- In app: *Data & Assumptions → Dataset & import → Re-import original workbook*, or upload a revised `.xlsx` with the same sheets.
- Re-imports upsert **source rows only**. App-created rows are untouched, and source rows edited in the app (`edited_at` set) keep their edits, with the original values still stored in `source_snapshot` and restorable through *Revert*.
- Validations run on every import: both target versions must match 3,200/2,800/1,800/₹2,40,000 and 3,600/3,200/2,200/₹3,00,000, and database row counts must equal unique workbook IDs.
- Originals download from `/api/datasets/attendee` and `/api/datasets/sponsor`.

## 19. Supabase setup

1. Create a project at supabase.com. Choose the Mumbai (`ap-south-1`) region for the lowest latency to IST users.
2. *Project Settings → Database → Connection string → Transaction pooler* → copy it into `DATABASE_URL` (keep the password).
3. Run `npm run db:setup` locally against that URL. Alternatively, paste both migration files into the SQL editor and then run `npm run db:import && npm run db:seed`.
4. RLS is enabled with no policies. That is intentional, because only the server connects.

## 20. Local execution

`npm run dev` for development; `npm run build && npm start` for production. A local Postgres works too: `DATABASE_URL=postgres://postgres@localhost:5432/rally`.

## 21. Deployment instructions (Vercel)

1. Push the repo to GitHub and import it in Vercel (framework: Next.js).
2. Add `DATABASE_URL` (pooler URL), `GEMINI_API_KEY` and optionally `GEMINI_MODEL` under *Settings → Environment Variables*.
3. Deploy. `next.config.ts` bundles `data/source/*.xlsx` and the PDF fonts into the serverless functions. Long routes (`/api/ai/chat`, `/api/import`, `/api/strategy/pdf`) set `maxDuration = 60`.
4. Visit `/api/health` to confirm the database and Gemini status.

## 22. Demo workflow (reproducible)

1. **Identify.** Overview at the default snapshot (20 Apr 2025). "What needs attention?" leads with *Creator Partners costs ₹337 per verified attendee* (2.4× the ₹142 attributed average).
2. **Investigate.** In the AI Growth Analyst, click *Start step 1*, or ask: "Which campaign is wasting the most marketing budget relative to registrations?" The analyst calls `compare_campaigns` and answers with numerators and denominators (₹59,000 ÷ 350 = ₹169 per registration).
3. **Diagnose.** "Why do you think this is happening?" It calls `get_campaign_performance` and the funnel tools: click→start 13.7% vs 17.3% average, a 50% show-up rate, and the caveat that the data shows correlation, not cause.
4. **Decide.** "How should we improve this?" It proposes a testable change (for example, performance-based creator pay with unique codes), a KPI, thresholds and an estimate, with the assumptions labelled.
5. **Execute.** "Create a task for the campaign owner." A preview card appears (owner Nisha Rao, deadline, linked to C03). Click **Confirm** or reply "confirm". The task is written, verified, and appears on **Tasks** with an AI badge.
6. **Reflect.** The sidebar task count, notifications, activity log and the campaign's task list all update. Setting a ₹60,000 allocation on Creator Partners makes a budget-limit insight appear on the Overview.
7. **Honesty.** Ask "What was the gender split of our attendees?" The analyst checks `get_data_quality_report` and explains that the dataset has no demographics.

Also try changing the snapshot to 1 Mar 2025. KPIs, charts, insights and AI answers switch to pre-event data (zero attendance, launch-plan targets).

## 23. Testing instructions

```bash
npm test            # analytics vs independent Python ground truth + AI orchestration loop (needs DATABASE_URL)
npm run test:api    # end-to-end API checks against a running server (BASE=http://localhost:3000)
npm run typecheck && npm run build
```

- `scripts/test-analytics.ts` compares identified, registrants, confirmed, attendees, spend and per-campaign spend/registrants/attendees at **3 snapshots** with `scripts/ground-truth.json`, computed independently in Python from the workbook. It also checks leakage, target switching, the trend total matching the KPIs, and that mutations flow through. **All pass.**
- `scripts/test-ai-loop.ts` drives the real orchestrator with a scripted stand-in model (test-only, never used by the app). It checks tool execution, evidence capture, follow-up history, proposal without a write, confirm → verified write, no duplication, and that tool errors surface. **All pass.**
- `scripts/test-api.mjs` covers task CRUD, validation, budget → insight, spend → snapshot, the edit → re-import → revert cycle, target versions, registration and double check-in (counted once), status versions by snapshot, ICE re-ranking, experiment → tasks, capacity capping, the 503 without a key, no key in HTML, the PDF having exactly 3 pages, and the locked reset. **26/26 pass.**

## 24. Known limitations

- **Live Gemini responses weren't exercised in the build sandbox.** It had no API key and no network route to Google. The orchestration, tools, confirmation and verification are tested end to end with a scripted model, and the SDK calls follow the official v3 API. Run the demo workflow once with a real key before presenting.
- No authentication or multi-user permissions: a single shared workspace. Supabase Auth could be added; the server-only data path already isolates the database.
- Attribution is single-source, as recorded. There is no multi-touch or incremental model, because the data has no holdouts.
- The forecast is a transparent linear model (constant marginal CPR). Real channels saturate, which is why experiments carry stop rules.
- Pacing curves assume linear progress. Late-campaign registration spikes make early pacing look pessimistic.
- People-level edits create new app records; existing source people and registrations aren't edited in place, so their history stays intact.
- Venue capacity is unknown until entered.
- The shadcn/ui components were written by hand in the shadcn style on Radix primitives, because the CLI registry wasn't reachable.

**Tools used:** Claude (AI pair-engineer) to design and write the code; Next.js, Tailwind, Radix, Recharts, React Hook Form, Zod, postgres.js, exceljs, @react-pdf/renderer and @google/genai (all open source); Google Fonts (Bricolage Grotesque, IBM Plex Mono, OFL); headless Chrome via playwright-core for visual QA. Reused: library APIs only. Everything else was written for this project and verified by the tests above.

---

### Screenshots

`docs/screenshots/` contains the Overview, campaign detail, Experiments, Tasks, the scenario model and the three slides. `docs/strategy-brief-sample.pdf` is a sample export from the seeded defaults. Add your name in *Strategy Brief* before exporting your submission copy.
