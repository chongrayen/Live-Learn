import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { getConfig } from "./config.js";
import { createTelegramClient } from "./telegram-client.js";
import { createTinyfishClient } from "./tinyfish-client.js";
import { createBot } from "./bot.js";
import { createNotesStore } from "./notes-store.js";
import { createVisualAssetStore } from "./visual-asset-store.js";
import { parseLearningRequest } from "./learning-request.js";
import { runResearchFlow } from "./research-flow.js";
import { DEFAULT_ASSISTANT_STYLE_ID, getAssistantStyle } from "./assistant-styles.js";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");
const GENERATED_VISUALS_DIR = path.resolve(process.cwd(), "generated_visuals");
const WEB_CHAT_SCOPE = "web";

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

function writeJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function getContentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();

  switch (extension) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "application/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}

function resolveSafePath(rootDir, requestedPath, fallbackFile = "") {
  const trimmedPath = requestedPath === "/" ? fallbackFile : requestedPath;
  const decodedPath = decodeURIComponent(trimmedPath);
  const normalizedPath = path.normalize(decodedPath).replace(/^(\.\.[/\\])+/, "");
  const absolutePath = path.resolve(rootDir, `.${normalizedPath}`);

  if (!absolutePath.startsWith(rootDir)) {
    return null;
  }

  return absolutePath;
}

function serveFile(response, absolutePath) {
  if (!absolutePath || !fs.existsSync(absolutePath) || fs.statSync(absolutePath).isDirectory()) {
    writeJson(response, 404, { ok: false, error: "Not found" });
    return;
  }

  response.writeHead(200, { "Content-Type": getContentType(absolutePath) });
  fs.createReadStream(absolutePath).pipe(response);
}

function getSessionId(urlObject, body = null) {
  return (
    body?.sessionId
    || urlObject.searchParams.get("session")
    || urlObject.searchParams.get("sessionId")
    || ""
  ).trim();
}

function getWebSessionScope(sessionId) {
  return {
    chatId: WEB_CHAT_SCOPE,
    userId: sessionId || "guest"
  };
}

function toVisualDeliveryAssets(renderedVisuals, research) {
  const localAssets = [];
  const generatedRoot = path.resolve(GENERATED_VISUALS_DIR);

  for (const visual of renderedVisuals || []) {
    const assetFiles = [
      { kind: "jpg", filePath: visual.jpgPath },
      { kind: "pdf", filePath: visual.pdfPath }
    ];

    for (const asset of assetFiles) {
      if (!asset.filePath) {
        continue;
      }

      const absolutePath = path.resolve(asset.filePath);
      if (!absolutePath.startsWith(generatedRoot)) {
        continue;
      }

      const relativePath = path.relative(generatedRoot, absolutePath).replace(/\\/g, "/");
      localAssets.push({
        title: visual.title,
        kind: asset.kind,
        url: `/generated_visuals/${relativePath}`
      });
    }
  }

  return [
    ...localAssets,
    ...((research?.visualAssets || []).map((asset) => ({
      title: asset.title,
      kind: asset.kind,
      url: asset.publicUrl
    })))
  ];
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

async function handleLearnApi(request, response, urlObject) {
  try {
    const body = await readJsonBody(request);
    const sessionId = getSessionId(urlObject, body);
    const prompt = String(body.prompt || body.topic || "").trim();
    const parsed = parseLearningRequest(prompt, "/learn");

    if (!parsed.topic) {
      writeJson(response, 400, {
        ok: false,
        error: "Enter a topic or a natural-language learning prompt."
      });
      return;
    }

    const sessionScope = getWebSessionScope(sessionId);
    const preference = await notesStore.getUserPreference({
      telegramChatId: sessionScope.chatId,
      telegramUserId: sessionScope.userId
    });
    const assistantStyle = getAssistantStyle(preference?.assistant_style || DEFAULT_ASSISTANT_STYLE_ID);

    const { research, warnings, renderedVisuals } = await runResearchFlow({
      topic: parsed.topic,
      originalRequestText: prompt,
      learningContext: parsed.learningContext,
      tinyfishClient,
      notesStore,
      visualAssetStore,
      sessionScope,
      assistantStyle
    });

    const topics = await notesStore.listTopicGroups({
      telegramChatId: sessionScope.chatId,
      telegramUserId: sessionScope.userId,
      limit: 100
    });

    writeJson(response, 200, {
      ok: true,
      research,
      warnings,
      visualAssets: toVisualDeliveryAssets(renderedVisuals, research),
      topics
    });
  } catch (error) {
    console.error(error);
    writeJson(response, 500, {
      ok: false,
      error: error.message
    });
  }
}

async function handleTopicsApi(response, urlObject) {
  try {
    const sessionScope = getWebSessionScope(getSessionId(urlObject));
    const topics = await notesStore.listTopicGroups({
      telegramChatId: sessionScope.chatId,
      telegramUserId: sessionScope.userId,
      limit: 100
    });

    writeJson(response, 200, {
      ok: true,
      topics
    });
  } catch (error) {
    console.error(error);
    writeJson(response, 500, {
      ok: false,
      error: error.message
    });
  }
}

async function handleRecapApi(response, urlObject) {
  try {
    const sessionScope = getWebSessionScope(getSessionId(urlObject));
    const topicQuery = String(urlObject.searchParams.get("topic") || "").trim();

    if (!topicQuery) {
      writeJson(response, 400, {
        ok: false,
        error: "Provide a topic to recap."
      });
      return;
    }

    const record = await notesStore.findBestTopicGroup({
      telegramChatId: sessionScope.chatId,
      telegramUserId: sessionScope.userId,
      query: topicQuery
    });

    if (!record) {
      writeJson(response, 404, {
        ok: false,
        error: `No saved topic matched "${topicQuery}".`
      });
      return;
    }

    writeJson(response, 200, {
      ok: true,
      record
    });
  } catch (error) {
    console.error(error);
    writeJson(response, 500, {
      ok: false,
      error: error.message
    });
  }
}

async function handleStreakApi(response, urlObject) {
  try {
    const sessionScope = getWebSessionScope(getSessionId(urlObject));
    const streak = await notesStore.getStreakSummary({
      telegramChatId: sessionScope.chatId,
      telegramUserId: sessionScope.userId
    });

    writeJson(response, 200, {
      ok: true,
      streak
    });
  } catch (error) {
    console.error(error);
    writeJson(response, 500, {
      ok: false,
      error: error.message
    });
  }
}

async function main() {
  await registerBotCommands(telegramClient);

  const server = http.createServer(async (request, response) => {
    const urlObject = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`);

    if (request.method === "GET" && (urlObject.pathname === "/health" || urlObject.pathname === "/api/health")) {
      writeJson(response, 200, { ok: true });
      return;
    }

    if (request.method === "GET" && urlObject.pathname === "/api/topics") {
      await handleTopicsApi(response, urlObject);
      return;
    }

    if (request.method === "GET" && urlObject.pathname === "/api/recap") {
      await handleRecapApi(response, urlObject);
      return;
    }

    if (request.method === "GET" && urlObject.pathname === "/api/streak") {
      await handleStreakApi(response, urlObject);
      return;
    }

    if (request.method === "POST" && urlObject.pathname === "/api/learn") {
      await handleLearnApi(request, response, urlObject);
      return;
    }

    if (request.method === "POST" && urlObject.pathname === "/telegram/webhook") {
      if (config.telegramSecretToken) {
        const providedSecret = request.headers["x-telegram-bot-api-secret-token"];
        if (providedSecret !== config.telegramSecretToken) {
          writeJson(response, 401, { ok: false, error: "Invalid Telegram secret token" });
          return;
        }
      }

      try {
        const update = await readJsonBody(request);
        await bot.handleUpdate(update);
        writeJson(response, 200, { ok: true });
      } catch (error) {
        console.error(error);
        writeJson(response, 500, { ok: false, error: error.message });
      }
      return;
    }

    if (request.method === "GET" && urlObject.pathname.startsWith("/generated_visuals/")) {
      const absolutePath = resolveSafePath(
        GENERATED_VISUALS_DIR,
        urlObject.pathname.replace("/generated_visuals", "")
      );
      serveFile(response, absolutePath);
      return;
    }

    if (request.method === "GET") {
      const absolutePath = resolveSafePath(PUBLIC_DIR, urlObject.pathname, "/index.html");
      serveFile(response, absolutePath);
      return;
    }

    writeJson(response, 404, { ok: false, error: "Not found" });
  });

  server.listen(config.port, () => {
    console.log(`Live&Learn backend listening on port ${config.port}`);
  });

  if (config.telegramMode === "polling") {
    void startPolling({ telegramClient, bot });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
