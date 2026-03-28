# Telegram Bot Backend

This is a Node.js backend for a Telegram learning bot that accepts commands, sends research jobs to TinyFish, and returns high-level study notes plus rendered visual study files.

## Supported commands

- `/start` - welcome message
- `/help` - usage guide
- `/learn <topic>` - research a topic and return learning notes
- `/cancel` - stop an active search
- `/recap <topic>` - quick recap of a saved topic
- `/streak` - view learning streaks and quiz counts
- `/topics` or `/topic` - list saved topics
- `/style` - choose the assistant tone and teaching mode
- plain text - treated as a topic to learn
- natural language prompts like `I have 5 mins to learn about machine learning`

## Delivery modes

- `polling` - easiest for local development, no public webhook required
- `webhook` - use when you have a public HTTPS endpoint for Telegram

## Setup

1. Copy `.env.example` to `.env`
2. Fill in:
   - `TELEGRAM_MODE=polling` for local development
   - `TELEGRAM_BOT_TOKEN`
   - `TINYFISH_API_KEY`
   - `TINYFISH_BASE_URL`
   - `TINYFISH_RESEARCH_PATH`
   - optionally set `TINYFISH_AUTH_MODE` to `bearer`, `x-api-key`, or `raw`
   - optionally set `TINYFISH_AUTH_HEADER` if TinyFish expects a custom header
   - set `TINYFISH_DEBUG_ERRORS=true` while debugging API failures
   - set `TINYFISH_MAX_WEBSITES=2` for quick testing, or `0` for normal full research
3. Start the server:

```bash
npm start
```

## Webhook endpoint

Send Telegram updates to:

```text
POST /telegram/webhook
```

If you set `TELEGRAM_SECRET_TOKEN`, Telegram should send the same value in the `X-Telegram-Bot-Api-Secret-Token` header.

If you use polling mode, no webhook setup is needed. Start the bot and send `/help` in Telegram.

## TinyFish request shape

The backend currently sends this payload to TinyFish:

```json
{
  "url": "https://duckduckgo.com/?q=machine%20learning",
  "goal": "Research the topic and return deep high-level study notes plus Mermaid-based visual specs in strict JSON",
  "browser_profile": "stealth",
  "api_integration": "telegram-bot"
}
```

This bot uses TinyFish's SSE endpoint and waits for the final `COMPLETE` event from the stream.

Expected TinyFish response shape:

```json
{
  "topic": "Machine Learning",
  "overview": "High-level summary",
  "notes": [
    {
      "title": "Core concepts",
      "points": ["Point 1", "Point 2"]
    }
  ],
  "visuals": [
    {
      "title": "Concept flow",
      "mermaid": "flowchart LR\n  Input --> Model --> Output",
      "explanation": "Short explanation of the diagram"
    }
  ],
  "sources": [
    {
      "title": "Source title",
      "url": "https://example.com"
    }
  ],
  "next_topics": ["Topic A", "Topic B"]
}
```

If your TinyFish API uses a different schema, update `src/tinyfish-client.js`.

The bot now treats visuals as a separate learning mode:

- text notes are returned directly in chat
- visual study assets are rendered into JPEG and PDF files and sent separately in Telegram

For quick testing, you can cap TinyFish to a small number of inspected websites with `TINYFISH_MAX_WEBSITES`. The current test setup uses `2`. Set it back to `0` when you want full research depth again.

## Supabase storage

The backend is prepared to persist completed notes to Supabase through the REST API when these env vars are set:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_NOTES_TABLE`
- `SUPABASE_ACTIVITY_TABLE`
- `SUPABASE_BUCKET`

Suggested table schema:

```sql
create table public.study_notes (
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

create table public.study_activity (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  occurred_at timestamptz,
  telegram_chat_id text not null,
  telegram_user_id text,
  activity_type text not null,
  topic text not null default '',
  metadata jsonb not null default '{}'::jsonb
);

create table public.user_preferences (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  telegram_chat_id text not null,
  telegram_user_id text not null,
  assistant_style text not null default 'calm_coach',
  unique (telegram_chat_id, telegram_user_id)
);
```

You can also run the ready-made SQL file:

```text
supabase-study-notes.sql
```

If the Supabase env vars are empty, the bot will skip persistence and continue running normally.

`SUPABASE_BUCKET` is used for rendered visual study assets such as exported diagrams and PDFs.

Rendered visual study assets can now also be uploaded into the configured Supabase bucket. The uploaded asset metadata is attached to the saved research payload under `raw_payload.visualAssets`.

For post-quiz follow-up research, each saved row now also includes:

- `study_summary`: a compact summary of the returned notes
- `note_outline`: section titles and point counts for quick indexing
- `deeper_aspect_seeds`: likely areas to deepen later
- `post_quiz_tinyfish_payload`: a ready-to-send TinyFish payload template for deeper follow-up research after quiz results are available

## Streak tracking

`/streak` summarizes:

- learning sessions completed today
- quizzes completed today
- total learning sessions
- total quiz completions
- current daily streak
- longest streak

Learning sessions are already inferred from `study_notes`.

Quiz completions should be written into `study_activity` with:

```json
{
  "activity_type": "quiz_completed",
  "topic": "machine learning",
  "metadata": {
    "score": 8,
    "total_questions": 10
  }
}
```

This backend is now prepared for that table, so once your quiz backend starts inserting those rows, `/streak` will include them automatically.

## Assistant Styles

Users can now choose a speaking mode with `/style` or from the first-run prompt in `/start`.

Current modes:

- `Strict Teacher`
- `Calm Coach`
- `Casual Buddy`
- `Storyteller`
- `Cowboy`

The selected mode is stored per `telegram_chat_id` plus `telegram_user_id`, so group members can each keep their own assistant tone.

## GitHub Prep

Before pushing this project to GitHub:

- keep `.env` local and out of version control
- commit `.env.example` with placeholder values only
- keep `node_modules/` and `generated_visuals/` ignored
- make sure your README does not contain live API keys or bot tokens
- run `supabase-study-notes.sql` in Supabase before expecting persistence to work

If you have not created a git repo yet, a typical flow is:

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin <your-github-repo-url>
git push -u origin main
```

## TinyFish debugging

If TinyFish is falling back instead of returning real research:

- verify `TINYFISH_BASE_URL` and `TINYFISH_RESEARCH_PATH`
- verify whether the API expects `Authorization: Bearer ...` or `X-API-Key`
- turn on `TINYFISH_DEBUG_ERRORS=true` to include the upstream API error in fallback notes
