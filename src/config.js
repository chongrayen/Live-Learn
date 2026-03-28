function requireEnv(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

export function getConfig() {
  return {
    port: Number(process.env.PORT || 3000),
    telegramMode: process.env.TELEGRAM_MODE || "polling",
    telegramBotToken: requireEnv("TELEGRAM_BOT_TOKEN"),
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
    supabaseNotesTable: process.env.SUPABASE_NOTES_TABLE || "study_notes",
    supabaseActivityTable: process.env.SUPABASE_ACTIVITY_TABLE || "study_activity",
    supabaseBucket: process.env.SUPABASE_BUCKET || "livenlearn"
  };
}
