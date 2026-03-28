function requireEnv(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export function getConfig() {
  const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN || process.env.TELEGRAM_BOT_KEY;

  if (!telegramBotToken) {
    throw new Error("Missing required environment variable: TELEGRAM_BOT_TOKEN");
  }

  return {
    port: Number(process.env.PORT || 3000),
    telegramMode: process.env.TELEGRAM_MODE || "polling",
    telegramBotToken,
    telegramSecretToken: process.env.TELEGRAM_SECRET_TOKEN || "",
    tinyfishApiKey: requireEnv("TINYFISH_API_KEY"),
    tinyfishBaseUrl: process.env.TINYFISH_BASE_URL || "https://agent.tinyfish.ai",
    tinyfishResearchPath: process.env.TINYFISH_RESEARCH_PATH || "/v1/automation/run-sse",
    tinyfishAuthMode: process.env.TINYFISH_AUTH_MODE || "x-api-key",
    tinyfishAuthHeader: process.env.TINYFISH_AUTH_HEADER || "X-API-Key",
    tinyfishDebugErrors: process.env.TINYFISH_DEBUG_ERRORS === "true",
    tinyfishMaxWebsites: Number(process.env.TINYFISH_MAX_WEBSITES || 0),
    supabaseUrl: process.env.SUPABASE_URL || "",
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || "",
    supabaseNotesTable: process.env.SUPABASE_NOTES_TABLE || process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes",
    supabaseActivityTable: process.env.SUPABASE_ACTIVITY_TABLE || "study_activity",
    supabaseBucket: process.env.SUPABASE_BUCKET || "livenlearn",
    quizAttemptsTable: process.env.SUPABASE_QUIZ_ATTEMPTS_TABLE || "quiz_attempts",
    progressReportsTable: process.env.SUPABASE_PROGRESS_REPORTS_TABLE || "progress_reports",
    openaiApiKey: process.env.OPENAI_API_KEY || "",
    generationModel: process.env.QUIZ_GENERATION_MODEL || process.env.AILEARN_GENERATION_MODEL || "gpt-4.1",
    cronSecret: process.env.CRON_SECRET || ""
  };
}
