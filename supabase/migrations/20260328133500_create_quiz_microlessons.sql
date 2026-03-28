create extension if not exists pgcrypto;

create table if not exists public.quiz_microlessons (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  learner_id text not null,
  topic text not null,
  attempt_ids uuid[] not null default '{}',
  attempts_count integer not null default 0,
  delivery_status text not null default 'ready'
    check (delivery_status in ('pending', 'ready', 'sent', 'reviewed', 'archived')),
  headline text,
  pattern_summary text,
  key_takeaways jsonb not null default '[]'::jsonb,
  lesson_body jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  reviewed_at timestamptz
);

create index if not exists quiz_microlessons_learner_topic_created_idx
  on public.quiz_microlessons (learner_id, topic, created_at desc);

create index if not exists quiz_microlessons_delivery_status_created_idx
  on public.quiz_microlessons (delivery_status, created_at desc);

create index if not exists quiz_microlessons_attempt_ids_gin_idx
  on public.quiz_microlessons using gin (attempt_ids);
