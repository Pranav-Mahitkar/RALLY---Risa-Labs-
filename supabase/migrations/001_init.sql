-- RALLY — CampusFest Growth Command Center
-- Schema v1. Safe to run on an empty Supabase Postgres database.
-- Source tables keep stable source IDs as primary keys. `origin` separates rows
-- imported from the workbook ('source') from rows created in the app ('app').
-- Source rows that a user edits keep their untouched workbook values in
-- `source_snapshot` and get an `edited_at` timestamp.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- reference
create table if not exists events (
  event_id        text primary key,
  event_name      text not null,
  history_start   date not null,
  history_end     date not null,
  event_starts_at timestamptz not null,
  event_ends_at   timestamptz not null,
  timezone        text not null default 'Asia/Kolkata',
  currency        text not null default 'INR',
  fictional       boolean not null default true,
  imported_at     timestamptz not null default now()
);

create table if not exists team_members (
  owner_id    text primary key,
  owner_name  text not null,
  role        text,
  email       text,
  origin      text not null default 'source' check (origin in ('source','app')),
  created_at  timestamptz not null default now()
);

create table if not exists target_versions (
  target_id                        text primary key,
  effective_at                     timestamptz not null,
  identified_external_people_goal  integer not null check (identified_external_people_goal >= 0),
  registration_goal                integer not null check (registration_goal >= 0),
  unique_external_visitors_goal    integer not null check (unique_external_visitors_goal >= 0),
  marketing_budget_inr             bigint  not null check (marketing_budget_inr >= 0),
  target_version                   text not null,
  note                             text,
  origin          text not null default 'source' check (origin in ('source','app')),
  source_snapshot jsonb,
  edited_at       timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists target_versions_effective_idx on target_versions (effective_at);

create table if not exists campaigns (
  campaign_id       text primary key,
  campaign_name     text not null,
  channel           text not null,
  target_audience   text,
  objective         text,
  owner_id          text references team_members(owner_id) on update cascade,
  created_at        timestamptz not null default now(),
  planned_start_at  timestamptz,
  planned_end_at    timestamptz,
  -- app-managed planning fields (not present in the source workbook)
  status            text not null default 'active' check (status in ('draft','active','paused','completed','cancelled')),
  budget_inr        bigint check (budget_inr is null or budget_inr >= 0),
  registration_goal integer check (registration_goal is null or registration_goal >= 0),
  attendee_goal     integer check (attendee_goal is null or attendee_goal >= 0),
  notes             text,
  origin            text not null default 'source' check (origin in ('source','app')),
  source_snapshot   jsonb,
  edited_at         timestamptz,
  updated_at        timestamptz not null default now()
);

create table if not exists marketing_daily (
  activity_id           text primary key,
  campaign_id           text not null references campaigns(campaign_id) on update cascade,
  activity_date         date not null,
  impressions           integer not null default 0 check (impressions >= 0),
  clicks                integer not null default 0 check (clicks >= 0),
  reported_reach        integer not null default 0 check (reported_reach >= 0),
  landing_page_sessions integer not null default 0 check (landing_page_sessions >= 0),
  registration_starts   integer not null default 0 check (registration_starts >= 0),
  marketing_spend_inr   bigint  not null default 0,   -- net posted; negative = vendor credit
  platform              text,
  note                  text,
  origin          text not null default 'source' check (origin in ('source','app')),
  source_snapshot jsonb,
  edited_at       timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists marketing_daily_date_idx on marketing_daily (activity_date);
create index if not exists marketing_daily_campaign_idx on marketing_daily (campaign_id, activity_date);

create table if not exists people (
  person_id          text primary key,
  person_name        text not null,
  person_type        text not null check (person_type in ('external','internal','staff','test')),
  first_seen_at      timestamptz not null,
  first_touch_source text,
  first_campaign_id  text references campaigns(campaign_id) on update cascade,
  owner_id           text references team_members(owner_id) on update cascade,
  origin          text not null default 'source' check (origin in ('source','app')),
  source_snapshot jsonb,
  edited_at       timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists people_type_seen_idx on people (person_type, first_seen_at);
create index if not exists people_first_campaign_idx on people (first_campaign_id);

create table if not exists interactions (
  interaction_id text primary key,
  person_id      text not null references people(person_id) on update cascade,
  campaign_id    text references campaigns(campaign_id) on update cascade,
  occurred_at    timestamptz not null,
  event_type     text not null,
  detail         text,
  origin         text not null default 'source' check (origin in ('source','app')),
  created_at     timestamptz not null default now()
);
create index if not exists interactions_occurred_idx on interactions (occurred_at);
create index if not exists interactions_campaign_idx on interactions (campaign_id, event_type);
create index if not exists interactions_person_idx on interactions (person_id);

create table if not exists registrations (
  registration_id text primary key,
  person_id       text not null references people(person_id) on update cascade,
  campaign_id     text references campaigns(campaign_id) on update cascade,
  registered_at   timestamptz not null,
  origin          text not null default 'source' check (origin in ('source','app')),
  created_at      timestamptz not null default now()
);
create index if not exists registrations_person_idx on registrations (person_id);
create index if not exists registrations_campaign_idx on registrations (campaign_id, registered_at);

create table if not exists registration_history (
  history_id      text primary key,
  registration_id text not null references registrations(registration_id) on update cascade on delete cascade,
  person_id       text not null references people(person_id) on update cascade,
  campaign_id     text references campaigns(campaign_id) on update cascade,
  effective_at    timestamptz not null,
  status          text not null check (status in ('interested','confirmed','waitlisted','cancelled')),
  origin          text not null default 'source' check (origin in ('source','app')),
  created_at      timestamptz not null default now()
);
create index if not exists registration_history_reg_idx on registration_history (registration_id, effective_at desc, history_id desc);

create table if not exists checkins (
  event_id        text primary key,
  person_id       text not null references people(person_id) on update cascade,
  registration_id text references registrations(registration_id) on update cascade,
  campaign_id     text references campaigns(campaign_id) on update cascade,
  occurred_at     timestamptz not null,
  result          text not null check (result in ('admitted','denied','pending')),
  verification    text not null check (verification in ('verified','unverified')),
  source          text,
  origin          text not null default 'source' check (origin in ('source','app')),
  created_at      timestamptz not null default now()
);
create index if not exists checkins_occurred_idx on checkins (occurred_at);
create index if not exists checkins_person_idx on checkins (person_id);

-- ---------------------------------------------------------------- import log
create table if not exists import_runs (
  id           uuid primary key default gen_random_uuid(),
  dataset      text not null,
  file_name    text not null,
  file_sha256  text,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null default 'running' check (status in ('running','succeeded','succeeded_with_warnings','failed')),
  triggered_by text not null default 'cli',
  counts       jsonb not null default '{}'::jsonb,
  duplicates   jsonb not null default '{}'::jsonb,
  validations  jsonb not null default '[]'::jsonb,
  errors       jsonb not null default '[]'::jsonb
);

-- ---------------------------------------------------------------- growth ops
create table if not exists experiments (
  id                         uuid primary key default gen_random_uuid(),
  slug                       text unique,
  title                      text not null,
  description                text not null default '',
  rationale                  text not null default '',
  linked_campaign_id         text references campaigns(campaign_id) on update cascade on delete set null,
  baseline_channel_ids       text[] not null default '{}',
  impact                     smallint not null default 5 check (impact between 1 and 10),
  confidence                 smallint not null default 5 check (confidence between 1 and 10),
  ease                       smallint not null default 5 check (ease between 1 and 10),
  impact_note                text,
  confidence_note            text,
  ease_note                  text,
  est_incremental_registrations integer not null default 0 check (est_incremental_registrations >= 0),
  est_incremental_attendees     integer not null default 0 check (est_incremental_attendees >= 0),
  overlap_pct                numeric(5,2) not null default 0 check (overlap_pct between 0 and 100),
  estimate_basis             text,
  budget_inr                 bigint not null default 0 check (budget_inr >= 0),
  resources                  text,
  timeline                   text,
  start_date                 date,
  end_date                   date,
  owner_id                   text references team_members(owner_id) on update cascade on delete set null,
  test_design                text,
  primary_kpi                text,
  kpi_metric                 text check (kpi_metric in ('registration_to_attendance_rate','cost_per_registration','cost_per_verified_attendee','click_to_start_rate','start_to_registration_rate','registrations','verified_attendees')),
  kpi_direction              text not null default 'higher' check (kpi_direction in ('higher','lower')),
  success_value              numeric,
  failure_value              numeric,
  secondary_kpis             text[] not null default '{}',
  risks                      text,
  success_threshold          text,
  failure_threshold          text,
  status                     text not null default 'proposed' check (status in ('proposed','approved','running','paused','completed','rejected')),
  decision                   text not null default 'test' check (decision in ('double_down','invest','test','reduce','reject')),
  priority_override          smallint,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);

create table if not exists tasks (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (length(title) between 3 and 200),
  description   text,
  status        text not null default 'todo' check (status in ('backlog','todo','in_progress','blocked','completed')),
  priority      text not null default 'medium' check (priority in ('low','medium','high','urgent')),
  owner_id      text references team_members(owner_id) on update cascade on delete set null,
  due_date      date,
  campaign_id   text references campaigns(campaign_id) on update cascade on delete set null,
  experiment_id uuid references experiments(id) on delete set null,
  created_by    text not null default 'user' check (created_by in ('user','ai','system')),
  source_ref    text,
  position      integer not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  completed_at  timestamptz
);
create index if not exists tasks_status_idx on tasks (status, due_date);
create index if not exists tasks_campaign_idx on tasks (campaign_id);
create index if not exists tasks_experiment_idx on tasks (experiment_id);

-- Forward-looking festival scenario (single row). Everything here is an
-- explicit user-entered assumption, never a source fact.
create table if not exists scenario (
  id                         smallint primary key default 1 check (id = 1),
  workspace_name             text not null default 'CampusFest Growth',
  presenter_name             text not null default '',
  city                       text not null default 'Bengaluru',
  festival_name              text not null default 'CampusFest 2027',
  festival_start             date,
  festival_end               date,
  venue_capacity_unique      integer check (venue_capacity_unique is null or venue_capacity_unique > 0),
  base_budget_inr            bigint not null default 300000,
  stretch_budget_inr         bigint,
  cpr_override_inr           numeric,
  show_rate_override         numeric check (show_rate_override is null or show_rate_override between 0 and 1),
  walkin_uplift_override     numeric check (walkin_uplift_override is null or walkin_uplift_override between 0 and 1),
  identified_to_reg_override numeric check (identified_to_reg_override is null or identified_to_reg_override between 0 and 1),
  stretch_show_rate_uplift_pp numeric not null default 5,
  audiences                  jsonb not null default '[]'::jsonb,
  city_sources               jsonb not null default '[]'::jsonb,
  updated_at                 timestamptz not null default now()
);

-- ---------------------------------------------------------------- AI analyst
create table if not exists ai_conversations (
  id         uuid primary key default gen_random_uuid(),
  title      text not null default 'New analysis',
  as_of_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ai_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references ai_conversations(id) on delete cascade,
  role            text not null check (role in ('user','assistant','system')),
  content         text not null,
  tool_calls      jsonb not null default '[]'::jsonb,   -- evidence: which backend functions ran
  as_of_date      date,
  model           text,
  error           text,
  created_at      timestamptz not null default now()
);
create index if not exists ai_messages_conv_idx on ai_messages (conversation_id, created_at);

-- Actions the AI proposes. Nothing changes until a user confirms; the server
-- executes the stored payload (never a client-supplied one) and verifies it.
create table if not exists ai_pending_actions (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid references ai_conversations(id) on delete cascade,
  message_id      uuid references ai_messages(id) on delete set null,
  kind            text not null check (kind in ('create_task','update_campaign_budget','update_experiment_status','update_campaign_status')),
  payload         jsonb not null,
  summary         text not null,
  status          text not null default 'proposed' check (status in ('proposed','executed','cancelled','failed')),
  result          jsonb,
  created_at      timestamptz not null default now(),
  resolved_at     timestamptz
);

-- ---------------------------------------------------------------- activity
create table if not exists activity_log (
  id          bigserial primary key,
  occurred_at timestamptz not null default now(),
  actor       text not null default 'user',
  entity      text not null,
  entity_id   text,
  action      text not null,
  summary     text not null,
  detail      jsonb
);
create index if not exists activity_log_time_idx on activity_log (occurred_at desc);

-- updated_at triggers
create or replace function rally_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['campaigns','experiments','tasks','scenario','ai_conversations'] loop
    execute format('drop trigger if exists %I_touch on %I', t, t);
    execute format('create trigger %I_touch before update on %I for each row execute function rally_touch_updated_at()', t, t);
  end loop;
end $$;

-- The app talks to Postgres from the server only (DATABASE_URL). Enable RLS
-- with no policies so the public anon key cannot read or write these tables.
do $$ declare t text; begin
  foreach t in array array['events','team_members','target_versions','campaigns','marketing_daily','people','interactions','registrations','registration_history','checkins','import_runs','experiments','tasks','scenario','ai_conversations','ai_messages','ai_pending_actions','activity_log'] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
