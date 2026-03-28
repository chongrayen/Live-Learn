create extension if not exists pgcrypto;

create table if not exists public.google_calendar_connections (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  connected_at timestamptz not null default now(),
  disabled_at timestamptz,
  learner_id text not null unique,
  telegram_chat_id text,
  google_calendar_id text not null default 'primary',
  calendar_timezone text,
  refresh_token text not null,
  access_token text,
  access_token_expires_at timestamptz,
  token_scope text[] not null default '{}',
  reminders_enabled boolean not null default true,
  create_events boolean not null default true,
  min_slot_minutes integer not null default 30 check (min_slot_minutes > 0),
  lookahead_minutes integer not null default 10 check (lookahead_minutes >= 0),
  session_minutes integer not null default 30 check (session_minutes > 0),
  quiet_hours_start smallint not null default 8 check (quiet_hours_start between 0 and 23),
  quiet_hours_end smallint not null default 21 check (quiet_hours_end between 0 and 23),
  event_title text not null default 'Live&Learn review',
  event_description text not null default 'Time to refresh key knowledge with Live&Learn.',
  last_scanned_at timestamptz,
  last_scan_status text,
  last_scan_error text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists google_calendar_connections_active_idx
  on public.google_calendar_connections (disabled_at, learner_id);

create table if not exists public.study_slot_nudges (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  learner_id text not null,
  telegram_chat_id text,
  google_calendar_id text not null default 'primary',
  notification_kind text not null default 'review'
    check (notification_kind in ('review', 'quiz', 'refresh')),
  slot_start_at timestamptz not null,
  slot_end_at timestamptz not null,
  scheduled_start_at timestamptz not null,
  scheduled_end_at timestamptz not null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'partial', 'failed', 'skipped')),
  telegram_sent boolean not null default false,
  calendar_event_created boolean not null default false,
  calendar_event_id text,
  calendar_event_link text,
  message_text text,
  error_text text,
  metadata jsonb not null default '{}'::jsonb,
  unique (learner_id, slot_start_at, slot_end_at, notification_kind)
);

create index if not exists study_slot_nudges_learner_created_idx
  on public.study_slot_nudges (learner_id, created_at desc);

create index if not exists study_slot_nudges_status_created_idx
  on public.study_slot_nudges (status, created_at desc);
