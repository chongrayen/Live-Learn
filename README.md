# Live&Learn

Live&Learn is a Node.js Telegram bot that turns a chat into a lightweight study workflow:

- research a topic with TinyFish
- save notes and topic history in Supabase
- generate quizzes with OpenAI
- build remediation and post-quiz micro-lessons
- render Mermaid-based study visuals to PDF and JPEG
- scan Google Calendar for short review slots and quiz windows

## What Is In This Repo

- `src/`: Telegram bot runtime, research flow, quiz flow, note formatting, visuals, and storage adapters
- `src/quiz/`: quiz engine, note retrieval, progress reporting, and TinyFish remediation
- `supabase/functions/`: Google Calendar OAuth and calendar scan Edge Functions
- `supabase/migrations/`: SQL migrations for note storage, calendar scheduling, and quiz micro-lessons
- `scripts/run-calendar-scan-at.ps1`: local helper to trigger the calendar scan at an exact time

## Prerequisites

- Node.js `20+`
- npm
- a Telegram bot token from BotFather
- a TinyFish API key
- a Supabase project if you want persistence, quizzes, reports, or calendar integration
- an OpenAI API key if you want `/quiz`
- Google OAuth credentials if you want `/calendar` and `/scan_now`

## Install

```bash
npm install
```

## Scripts

```bash
npm start
npm run dev
npm run check
```

- `npm start`: runs the bot from `src/server.js`
- `npm run dev`: runs the bot in watch mode
- `npm run check`: syntax-checks the main bot and quiz modules

## Environment Setup

The bot loads `.env` automatically at startup. Copy `.env.example` to `.env`, then fill in the variables you need.

### Minimum variables to boot the bot

```bash
TELEGRAM_BOT_TOKEN=your-telegram-bot-token
TINYFISH_API_KEY=your-tinyfish-api-key
```

`TELEGRAM_BOT_KEY` is also accepted as a fallback for `TELEGRAM_BOT_TOKEN`.

### Recommended full local `.env`

```bash
PORT=3000
TELEGRAM_MODE=polling
TELEGRAM_BOT_TOKEN=your-telegram-bot-token
TELEGRAM_SECRET_TOKEN=

TINYFISH_API_KEY=your-tinyfish-api-key
TINYFISH_BASE_URL=https://agent.tinyfish.ai
TINYFISH_RESEARCH_PATH=/v1/automation/run-sse
TINYFISH_AUTH_MODE=x-api-key
TINYFISH_AUTH_HEADER=X-API-Key
TINYFISH_DEBUG_ERRORS=true
TINYFISH_MAX_WEBSITES=0

SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_NOTES_TABLE=study_notes
SUPABASE_ACTIVITY_TABLE=study_activity
SUPABASE_BUCKET=livenlearn
SUPABASE_QUIZ_ATTEMPTS_TABLE=quiz_attempts
SUPABASE_PROGRESS_REPORTS_TABLE=progress_reports

OPENAI_API_KEY=your-openai-api-key
QUIZ_GENERATION_MODEL=gpt-4.1

CRON_SECRET=shared-secret-for-calendar-scan
```

Backward-compatible fallbacks still supported by the code:

- `SUPABASE_STUDY_NOTES_TABLE` for `SUPABASE_NOTES_TABLE`
- `AILEARN_GENERATION_MODEL` for `QUIZ_GENERATION_MODEL`

Useful optional legacy tuning vars still read by parts of the quiz flow:

- `AILEARN_TELEGRAM_QUESTIONS`
- `AILEARN_TINYFISH_TIMEOUT`
- `AILEARN_TELEGRAM_CHAT_ID`

### Feature-to-config map

- Research only: `TELEGRAM_BOT_TOKEN` and `TINYFISH_API_KEY`
- Saved notes, `/topics`, `/recap`, `/streak`, style persistence, and uploaded visual asset URLs: add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- `/quiz` and `/report`: add `OPENAI_API_KEY`, `SUPABASE_URL`, and either `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_ANON_KEY`
- `/calendar` and `/scan_now`: add `CRON_SECRET`, deploy the Supabase Edge Functions, and set the Google/Supabase function secrets listed below

## Supabase Setup

Apply the included migrations:

```bash
supabase db push
```

If you are applying SQL manually, this repo already includes migrations for:

- `study_notes`
- `study_activity`
- `user_preferences`
- `google_calendar_connections`
- `study_slot_nudges`
- `quiz_microlessons`

### Missing quiz table migration

The bot also writes to `quiz_attempts` and `progress_reports`, but this repository does not currently include a migration for those two tables. Create them manually before using `/quiz` and `/report`.

Example schema that matches the current code:

```sql
create extension if not exists pgcrypto;

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  learner_id text not null,
  topic text not null,
  question_text text not null,
  question_source text not null default 'openai_notes',
  notes_source_ref text,
  answer_text text,
  verdict text not null,
  score double precision not null,
  misconception_tags jsonb not null default '[]'::jsonb,
  missing_points jsonb not null default '[]'::jsonb,
  source_urls jsonb not null default '[]'::jsonb,
  microlesson_used boolean not null default false,
  microlesson_source text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists quiz_attempts_learner_topic_created_idx
  on public.quiz_attempts (learner_id, topic, created_at desc);

create table if not exists public.progress_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  learner_id text not null,
  topic text,
  attempts_count integer not null default 0,
  recent_accuracy double precision,
  previous_accuracy double precision,
  accuracy_delta double precision,
  improving_tags jsonb not null default '[]'::jsonb,
  worsening_tags jsonb not null default '[]'::jsonb,
  strongest_recent_tags jsonb not null default '[]'::jsonb,
  report_body jsonb not null default '{}'::jsonb
);

create index if not exists progress_reports_learner_topic_created_idx
  on public.progress_reports (learner_id, topic, created_at desc);
```

### Storage bucket

If you want uploaded public visual URLs in saved research payloads, create a Supabase Storage bucket named `livenlearn` or set `SUPABASE_BUCKET` to your bucket name.

This code generates public URLs with:

```text
/storage/v1/object/public/<bucket>/<objectPath>
```

So the bucket should be public unless you plan to change the delivery model.

## Running The Bot

### Polling mode

This is the easiest local setup:

```bash
npm start
```

With `TELEGRAM_MODE=polling`, the process:

- deletes any existing webhook
- registers the bot commands
- polls Telegram for updates

### Webhook mode

Set:

```bash
TELEGRAM_MODE=webhook
PORT=3000
TELEGRAM_SECRET_TOKEN=optional-shared-secret
```

The server exposes:

- `GET /health`
- `POST /telegram/webhook`

If you use `TELEGRAM_SECRET_TOKEN`, Telegram must send the same value in the `X-Telegram-Bot-Api-Secret-Token` header.

This repo does not auto-register the webhook with Telegram. In webhook mode you still need to point Telegram at your public HTTPS endpoint yourself.

## Telegram Commands

- `/start`
- `/help`
- `/learn <topic>`
- `/quiz [topic]`
- `/stop`
- `/cancel`
- `/recap <topic>`
- `/report [topic]`
- `/streak`
- `/topics`
- `/topic`
- `/style`
- `/calendar`
- `/scan_now`

The bot also accepts plain-language study prompts such as:

- `I have 5 mins to learn about machine learning`
- `Give me a deep lesson on reinforcement learning`
- `Teach me about transformers`

## Bot Behavior

- `/learn` starts a TinyFish research run and sends progress heartbeats every 30 seconds
- research results are formatted into notes, source links, and optional rendered visuals
- Mermaid visuals are rendered into `generated_visuals/` as PDF and JPEG before Telegram delivery
- saved topics can be revisited through `/topics` and `/recap`
- `/style` persists assistant tone in `user_preferences` when Supabase is configured
- `/quiz` builds a question set from saved notes, grades answers, stores attempts, and sends a post-quiz micro-lesson when needed
- `/scan_now` calls the Supabase Edge Function directly for the current Telegram chat using `CRON_SECRET`

## Google Calendar Integration

The calendar flow is split between the Telegram bot and Supabase Edge Functions:

1. The learner runs `/calendar`
2. The bot returns a Google OAuth link
3. The OAuth callback stores the calendar connection in Supabase
4. A scheduled or manual scan checks for free slots
5. The learner gets a Telegram nudge for either a short `10-15` minute review gap or a `30` minute quiz window

### Deploy the Edge Functions

```bash
supabase functions deploy google-calendar-oauth-start
supabase functions deploy google-calendar-oauth-callback
supabase functions deploy calendar-slot-scan
```

### Required Supabase function secrets

```bash
supabase secrets set SUPABASE_URL=...
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...
supabase secrets set GOOGLE_CLIENT_ID=...
supabase secrets set GOOGLE_CLIENT_SECRET=...
supabase secrets set GOOGLE_OAUTH_STATE_SECRET=...
supabase secrets set CRON_SECRET=...
supabase secrets set TELEGRAM_BOT_KEY=...
```

Important: the Edge Function currently reads `TELEGRAM_BOT_KEY`, not `TELEGRAM_BOT_TOKEN`, for Telegram nudge delivery. Set that secret to the same bot token.

### Optional calendar tuning secrets

```bash
supabase secrets set CALENDAR_MIN_SLOT_MINUTES=30
supabase secrets set CALENDAR_LOOKAHEAD_MINUTES=10
supabase secrets set CALENDAR_SESSION_MINUTES=30
supabase secrets set CALENDAR_QUIET_HOURS_START=8
supabase secrets set CALENDAR_QUIET_HOURS_END=21
supabase secrets set CALENDAR_SCAN_HORIZON_MINUTES=120
supabase secrets set CALENDAR_EVENT_TITLE="Live&Learn review"
supabase secrets set CALENDAR_EVENT_DESCRIPTION="Time to refresh key knowledge with Live&Learn."
```

### Google OAuth redirect URI

```text
https://<your-project-ref>.supabase.co/functions/v1/google-calendar-oauth-callback
```

### Trigger the scan manually

From Telegram:

- `/scan_now`

From PowerShell:

```powershell
.\scripts\run-calendar-scan-at.ps1 -Time "15:25" -ChatId "123456789"
.\scripts\run-calendar-scan-at.ps1 -Time "15:25" -ChatId "123456789" -DryRun
.\scripts\run-calendar-scan-at.ps1 -Date "2026-03-28" -Time "15:25" -LearnerId "telegram:123456789"
```

The script reads `.env` automatically and falls back to `SUPABASE_URL`, `CRON_SECRET`, `TELEGRAM_CHAT_ID`, or `AILEARN_TELEGRAM_CHAT_ID` from the environment.

## Notes And Caveats

- `.env` is intentionally gitignored
- `generated_visuals/` is intentionally gitignored
- `npm run check` only does syntax validation, not integration tests
- the current calendar scan records every nudge as `notification_kind = 'review'` even when the slot is quiz-sized
- webhook registration with Telegram is manual
- `.env.example` is currently not exhaustive; the list in this README reflects the actual code paths as of March 28, 2026
