# Live&Learn

This repository now contains two complementary Live&Learn flows:

- `src/`: a Telegram bot backend that accepts learning requests, sends research jobs to TinyFish, stores notes in Supabase, and renders visual study assets.
- `kwangyang/`: the AILearn CLI and quiz loop for question generation, remediation, progress tracking, and Telegram-based quiz delivery.

Both flows can coexist in the same repo because they share the same product direction:

- TinyFish for web research and remediation context
- Supabase for persistence and scheduling data
- Google Calendar via Supabase Edge Functions for study nudges

## Project layout

```text
src/        Telegram research backend
kwangyang/  CLI, quiz engine, and Telegram quiz bot
supabase/   Edge Functions and SQL migrations
```

## Install

```bash
npm install
```

## Available scripts

```bash
npm start
npm run dev
npm run ailearn -- --topic "LLMs and inference"
npm run ailearn:telegram
npm run check
```

What each script does:

- `npm start`: run the Telegram research backend from `src/server.js`
- `npm run dev`: run the backend in watch mode
- `npm run ailearn -- --topic "..."`: run the AILearn CLI from `kwangyang/main.js`
- `npm run ailearn:telegram`: run the Telegram quiz bot from `kwangyang/main.js --telegram`
- `npm run check`: syntax-check both main entrypoints

## Environment setup

Copy `.env.example` to `.env`, then add the variables you need for the flow you want to run.

### Shared / common

```bash
TINYFISH_API_KEY=sk-tinyfish-*****
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

### Telegram research backend in `src/`

```bash
PORT=3000
TELEGRAM_MODE=polling
TELEGRAM_BOT_TOKEN=your-telegram-bot-token
TELEGRAM_SECRET_TOKEN=
TINYFISH_BASE_URL=https://agent.tinyfish.ai
TINYFISH_RESEARCH_PATH=/v1/automation/run-sse
TINYFISH_AUTH_MODE=x-api-key
TINYFISH_AUTH_HEADER=X-API-Key
TINYFISH_DEBUG_ERRORS=true
TINYFISH_MAX_WEBSITES=0
SUPABASE_NOTES_TABLE=study_notes
SUPABASE_ACTIVITY_TABLE=study_activity
SUPABASE_BUCKET=livenlearn
```

### AILearn CLI / quiz flow in `kwangyang/`

```bash
OPENAI_API_KEY=your-openai-api-key
AILEARN_LEARNER_ID=default
AILEARN_TELEGRAM_CHAT_ID=
AILEARN_NOTES_FILE=
AILEARN_PROGRESS_STORE=data/progress.json
AILEARN_GENERATION_MODEL=gpt-4.1
SUPABASE_STUDY_NOTES_TABLE=study_notes
SUPABASE_QUIZ_ATTEMPTS_TABLE=quiz_attempts
SUPABASE_PROGRESS_REPORTS_TABLE=progress_reports
TELEGRAM_BOT_KEY=your-telegram-bot-token
```

## Telegram research backend

The backend in `src/` accepts Telegram commands, starts TinyFish research, formats notes, and optionally persists results to Supabase.

Supported commands:

- `/start`
- `/help`
- `/learn <topic>`
- `/cancel`
- `/recap <topic>`
- `/streak`
- `/topics` or `/topic`
- `/style`
- plain text prompts such as `I have 5 mins to learn about machine learning`

Delivery modes:

- `polling`: easiest for local development
- `webhook`: use when you have a public HTTPS endpoint

Start it with:

```bash
npm start
```

Webhook endpoint:

```text
POST /telegram/webhook
```

If you set `TELEGRAM_SECRET_TOKEN`, Telegram should send the same value in the `X-Telegram-Bot-Api-Secret-Token` header.

The backend currently sends TinyFish a payload shaped like:

```json
{
  "url": "https://duckduckgo.com/?q=machine%20learning",
  "goal": "Research the topic and return deep high-level study notes plus Mermaid-based visual specs in strict JSON",
  "browser_profile": "stealth",
  "api_integration": "telegram-bot"
}
```

## AILearn CLI and quiz flow

The `kwangyang/` flow focuses on learning reinforcement:

- generate quiz questions from stored study notes
- grade answers with OpenAI
- call TinyFish after weak answers to build remediation context
- persist quiz attempts and progress reports
- optionally run as a Telegram quiz bot

Run the CLI:

```bash
npm run ailearn -- --topic "LLMs and inference"
```

If `--topic` is omitted, the app prompts for one interactively.

Print a progress report:

```bash
npm run ailearn -- --learner-id default --topic "LLMs and inference" --report-only
```

Run the quiz bot:

```bash
npm run ailearn:telegram
```

## Supabase

For note storage used by the Telegram backend, you can run:

```text
supabase-study-notes.sql
```

For the AILearn quiz flow and Google Calendar scheduling, the repo also includes:

- `supabase/migrations/`
- `supabase/functions/`

The current Edge Functions cover:

- Google OAuth start
- Google OAuth callback
- calendar slot scanning

Deploy them with:

```bash
supabase functions deploy google-calendar-oauth-start
supabase functions deploy google-calendar-oauth-callback
supabase functions deploy calendar-slot-scan
```

## Google Calendar integration

The first-pass calendar integration is built around Telegram plus Supabase Edge Functions:

- the learner runs `/calendar` in Telegram
- the bot returns a Google OAuth link
- a scheduled scanner checks for free slots
- Live&Learn can send a Telegram reminder and create a calendar event

Required Supabase secrets:

```bash
supabase secrets set GOOGLE_CLIENT_ID=...
supabase secrets set GOOGLE_CLIENT_SECRET=...
supabase secrets set GOOGLE_OAUTH_STATE_SECRET=...
supabase secrets set CRON_SECRET=...
supabase secrets set TELEGRAM_BOT_KEY=...
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=...
```

Optional tuning secrets:

```bash
supabase secrets set CALENDAR_MIN_SLOT_MINUTES=30
supabase secrets set CALENDAR_LOOKAHEAD_MINUTES=10
supabase secrets set CALENDAR_SESSION_MINUTES=30
supabase secrets set CALENDAR_QUIET_HOURS_START=8
supabase secrets set CALENDAR_QUIET_HOURS_END=21
supabase secrets set CALENDAR_SCAN_HORIZON_MINUTES=120
```

Google OAuth redirect URI:

```text
https://<your-project-ref>.supabase.co/functions/v1/google-calendar-oauth-callback
```

## Notes

- Keep `.env` local and out of version control.
- Keep `node_modules/` and `generated_visuals/` ignored.
- Make sure no live API keys or bot tokens are committed.
- `local-backup/` still contains your pre-merge copies if you want to review them later.
