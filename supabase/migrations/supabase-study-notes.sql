create extension if not exists pgcrypto;

create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  telegram_chat_id text not null,
  telegram_user_id text,
  topic text not null,
  original_request_text text not null,
  requested_style text not null,
  available_minutes integer,
  overview text not null,
  notes jsonb not null,
  diagrams jsonb not null default '[]'::jsonb,
  sources jsonb not null default '[]'::jsonb,
  next_topics jsonb not null default '[]'::jsonb,
  study_summary text not null,
  note_outline jsonb not null default '[]'::jsonb,
  deeper_aspect_seeds jsonb not null default '[]'::jsonb,
  post_quiz_tinyfish_payload jsonb not null default '{}'::jsonb,
  raw_payload jsonb not null
);

create table if not exists public.study_activity (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  occurred_at timestamptz,
  telegram_chat_id text not null,
  telegram_user_id text,
  activity_type text not null,
  topic text not null default '',
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists study_notes_chat_user_created_idx
  on public.study_notes (telegram_chat_id, telegram_user_id, created_at desc);

create index if not exists study_activity_chat_user_created_idx
  on public.study_activity (telegram_chat_id, telegram_user_id, created_at desc);

create index if not exists study_activity_type_created_idx
  on public.study_activity (activity_type, created_at desc);

create table if not exists public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  telegram_chat_id text not null,
  telegram_user_id text not null,
  assistant_style text not null default 'calm_coach',
  unique (telegram_chat_id, telegram_user_id)
);

create index if not exists user_preferences_chat_user_idx
  on public.user_preferences (telegram_chat_id, telegram_user_id);
