import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { getConfig } from "./config.js";
import { createTelegramClient } from "./telegram-client.js";
import { createTinyfishClient } from "./tinyfish-client.js";
import { createBot } from "./bot.js";
import { createNotesStore } from "./notes-store.js";
import { createVisualAssetStore } from "./visual-asset-store.js";

function normalizeEnvValue(value) {
  const trimmed = value.trim();

  if (
    (trimmed.startsWith("\"") && trimmed.endsWith("\""))
    || (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function loadEnvFile() {
  try {
    const envPath = path.resolve(process.cwd(), ".env");

    if (!fs.existsSync(envPath)) {
      return;
    }

    const content = fs.readFileSync(envPath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        continue;
      }

      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) {
        continue;
      }

      const key = trimmed.slice(0, separatorIndex).trim();
      const value = normalizeEnvValue(trimmed.slice(separatorIndex + 1));
      if (!process.env[key]) {
        process.env[key] = value;
      }
    }
  } catch (error) {
    console.warn(`Unable to load .env: ${error.message}`);
  }
}

async function readJsonBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  const body = Buffer.concat(chunks).toString("utf8");
  return body ? JSON.parse(body) : {};
}

async function registerBotCommands(telegramClient) {
  const commands = [
    {
      command: "start",
      description: "Start the bot"
    },
    {
      command: "help",
      description: "View available commands"
    },
    {
      command: "learn",
      description: "Research a topic and get learning notes"
    },
    {
      command: "quiz",
      description: "Start a quiz on a saved or new topic"
    },
    {
      command: "cancel",
      description: "Stop your active search"
    },
    {
      command: "stop",
      description: "Stop the current quiz session"
    },
    {
      command: "recap",
      description: "Quick recap of a saved topic"
    },
    {
      command: "report",
      description: "Show your quiz progress report"
    },
    {
      command: "style",
      description: "Choose your assistant mode"
    },
    {
      command: "streak",
      description: "Check your learning streak"
    },
    {
      command: "calendar",
      description: "Connect Google Calendar"
    },
    {
      command: "scan_now",
      description: "Run a calendar slot scan now"
    },
    {
      command: "topics",
      description: "Browse your saved topics"
    },
    {
      command: "topic",
      description: "List your saved topics"
    }
  ];

  const scopes = [
    undefined,
    { type: "all_private_chats" },
    { type: "all_group_chats" },
    { type: "all_chat_administrators" }
  ];
  const languageCodes = [undefined, "en"];

  for (const scope of scopes) {
    for (const languageCode of languageCodes) {
      const extra = {};
      if (scope) {
        extra.scope = scope;
      }
      if (languageCode) {
        extra.language_code = languageCode;
      }
      await telegramClient.deleteMyCommands(extra);
    }
  }

  for (const scope of scopes) {
    for (const languageCode of languageCodes) {
      const extra = {};
      if (scope) {
        extra.scope = scope;
      }
      if (languageCode) {
        extra.language_code = languageCode;
      }
      await telegramClient.setMyCommands(commands, extra);
    }
  }
}

async function startPolling({ telegramClient, bot }) {
  await telegramClient.deleteWebhook(false);
  console.log("Telegram polling mode enabled");

  let offset = 0;

  while (true) {
    try {
      const updates = await telegramClient.getUpdates(offset, 30);

      for (const update of updates) {
        offset = update.update_id + 1;
        await bot.handleUpdate(update);
      }
    } catch (error) {
      console.error(`Polling error: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

loadEnvFile();

const config = getConfig();
const telegramClient = createTelegramClient(config.telegramBotToken);
const tinyfishClient = createTinyfishClient({
  baseUrl: config.tinyfishBaseUrl,
  researchPath: config.tinyfishResearchPath,
  apiKey: config.tinyfishApiKey,
  authMode: config.tinyfishAuthMode,
  authHeader: config.tinyfishAuthHeader,
  debugErrors: config.tinyfishDebugErrors,
  maxWebsites: config.tinyfishMaxWebsites
});
const notesStore = createNotesStore({
  supabaseUrl: config.supabaseUrl,
  serviceRoleKey: config.supabaseServiceRoleKey,
  tableName: config.supabaseNotesTable,
  activityTableName: config.supabaseActivityTable
});
const visualAssetStore = createVisualAssetStore({
  supabaseUrl: config.supabaseUrl,
  serviceRoleKey: config.supabaseServiceRoleKey,
  bucket: config.supabaseBucket
});
const bot = createBot({
  telegramClient,
  tinyfishClient,
  notesStore,
  visualAssetStore,
  quizConfig: {
    supabaseUrl: config.supabaseUrl,
    supabaseServiceRoleKey: config.supabaseServiceRoleKey,
    supabaseAnonKey: config.supabaseAnonKey,
    openaiApiKey: config.openaiApiKey,
    generationModel: config.generationModel,
    studyNotesTable: config.supabaseNotesTable,
    quizAttemptsTable: config.quizAttemptsTable,
    progressReportsTable: config.progressReportsTable,
    cronSecret: config.cronSecret,
    tinyfishApiKey: config.tinyfishApiKey
  }
});

async function main() {
  await registerBotCommands(telegramClient);

  if (config.telegramMode === "polling") {
    await startPolling({ telegramClient, bot });
    return;
  }

  const server = http.createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok: true }));
      return;
    }

    if (request.method === "POST" && request.url === "/telegram/webhook") {
      if (config.telegramSecretToken) {
        const providedSecret = request.headers["x-telegram-bot-api-secret-token"];
        if (providedSecret !== config.telegramSecretToken) {
          response.writeHead(401, { "Content-Type": "application/json" });
          response.end(JSON.stringify({ ok: false, error: "Invalid Telegram secret token" }));
          return;
        }
      }

      try {
        const update = await readJsonBody(request);
        await bot.handleUpdate(update);
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: true }));
      } catch (error) {
        console.error(error);
        response.writeHead(500, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ ok: false, error: error.message }));
      }
      return;
    }

    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  server.listen(config.port, () => {
    console.log(`Telegram bot backend listening on port ${config.port} in webhook mode`);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
