import "dotenv/config";

import fs from "node:fs/promises";
import path from "node:path";

import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";

import { LiveLearnEngine } from "./engine.js";
import { inferDomain } from "./domainProfiles.js";
import { NotesContextProvider } from "./noteContext.js";
import { createProgressStore } from "./supabaseProgressStore.js";
import { TinyFishRemediationProvider } from "./tinyfishRemediation.js";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const TELEGRAM_MESSAGE_LIMIT = 4096;
const DEFAULT_QUESTION_COUNT = Math.max(1, Number(process.env.AILEARN_TELEGRAM_QUESTIONS || 5));
const QUESTION_COUNT_OPTIONS = [3, 5, 10];

function splitMessage(text, maxLength = TELEGRAM_MESSAGE_LIMIT) {
  const normalized = String(text ?? "").trim();

  if (!normalized) {
    return [""];
  }

  if (normalized.length <= maxLength) {
    return [normalized];
  }

  const chunks = [];
  let remaining = normalized;

  while (remaining.length > maxLength) {
    let splitIndex = remaining.lastIndexOf("\n", maxLength);
    if (splitIndex < maxLength * 0.5) {
      splitIndex = maxLength;
    }

    chunks.push(remaining.slice(0, splitIndex).trim());
    remaining = remaining.slice(splitIndex).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

function inlineKeyboard(rows) {
  return { inline_keyboard: rows };
}

function commandArgument(text, command) {
  const pattern = new RegExp(`^\\/${command}(?:@\\w+)?(?:\\s+([\\s\\S]+))?$`, "i");
  const match = String(text ?? "").trim().match(pattern);
  return match?.[1]?.trim() || "";
}

function formatQuestion(question, turnNumber, totalTurns) {
  const lines = [
    `Turn ${turnNumber}/${totalTurns}`,
    "",
    "Question",
    question.stem,
    "",
    "Why now",
    question.why_this_now,
  ];

  if (Array.isArray(question.source_urls) && question.source_urls.length > 0) {
    lines.push("", "Sources", ...question.source_urls.slice(0, 5).map((source) => `- ${source}`));
  }

  return lines.join("\n");
}

function formatEvaluation(evaluation) {
  const lines = [
    `Verdict: ${evaluation.verdict} | Score: ${Number(evaluation.score).toFixed(2)}`,
    "",
    evaluation.feedback,
  ];

  if (Array.isArray(evaluation.missing_points) && evaluation.missing_points.length > 0) {
    lines.push("", "Missing points", ...evaluation.missing_points.map((point) => `- ${point}`));
  }

  return lines.join("\n");
}

function formatConsolidatedMicroLesson(microLesson) {
  const lines = ["Post-quiz micro-lesson"];

  if (microLesson.headline) {
    lines.push("", microLesson.headline);
  }
  if (microLesson.pattern_summary) {
    lines.push("", "Pattern summary", microLesson.pattern_summary);
  }
  if (Array.isArray(microLesson.key_takeaways) && microLesson.key_takeaways.length > 0) {
    lines.push("", "Key takeaways", ...microLesson.key_takeaways.map((item) => `- ${item}`));
  }
  if (microLesson.alternative_explanation) {
    lines.push("", "Alternative explanation", microLesson.alternative_explanation);
  }
  if (microLesson.worked_example) {
    lines.push("", "Worked example", microLesson.worked_example);
  }
  if (microLesson.common_confusion) {
    lines.push("", "Common confusion", microLesson.common_confusion);
  }
  if (microLesson.mnemonic) {
    lines.push("", "Mnemonic", microLesson.mnemonic);
  }
  if (Array.isArray(microLesson.next_steps) && microLesson.next_steps.length > 0) {
    lines.push("", "Next steps", ...microLesson.next_steps.map((item) => `- ${item}`));
  }

  return lines.join("\n");
}

function formatReport(report) {
  const lines = ["Progress report", "", `Attempts tracked: ${report.attempts_total}`];

  if (report.recent_accuracy !== null) {
    lines.push(`Recent accuracy: ${report.recent_accuracy}`);
  }
  if (report.previous_accuracy !== null) {
    lines.push(`Previous accuracy: ${report.previous_accuracy}`);
  }
  if (report.accuracy_delta !== null) {
    lines.push(`Accuracy delta: ${report.accuracy_delta > 0 ? "+" : ""}${report.accuracy_delta}`);
  }
  if (Array.isArray(report.improving_tags) && report.improving_tags.length > 0) {
    lines.push(`Improving areas: ${report.improving_tags.join(", ")}`);
  }
  if (Array.isArray(report.worsening_tags) && report.worsening_tags.length > 0) {
    lines.push(`Needs attention: ${report.worsening_tags.join(", ")}`);
  }

  return lines.join("\n");
}

function helpText() {
  return [
    "Live&Learn bot commands",
    "",
    "/quiz - start a guided quiz setup",
    "/calendar - get your Google Calendar connect link",
    "/report [topic] - show a progress report",
    "/stop - stop the current quiz session",
    "/help - show this help",
    "",
    "After /quiz, just reply with your free-text answer to each question.",
  ].join("\n");
}

function topicChoiceText(previousTopic) {
  if (!previousTopic) {
    return [
      "No previous topic was found for this chat.",
      "",
      "Send the new topic you want to study.",
    ].join("\n");
  }

  return [
    `Use previous topic: "${previousTopic}"?`,
    "",
    "Or choose a new topic.",
  ].join("\n");
}

function questionCountText(topic) {
  return [
    `Topic: ${topic}`,
    "",
    "How many questions do you want?",
  ].join("\n");
}

function calendarConnectUrl(chatId) {
  if (!process.env.SUPABASE_URL) {
    return null;
  }

  const url = new URL("/functions/v1/google-calendar-oauth-start", process.env.SUPABASE_URL);
  url.searchParams.set("learner_id", `telegram:${chatId}`);
  url.searchParams.set("telegram_chat_id", chatId);
  return url.toString();
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createTelegramClient(botToken) {
  async function callTelegram(method, payload) {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      const description = data.description || `Telegram API request failed with status ${response.status}`;
      throw new Error(description);
    }

    return data.result;
  }

  async function sendMultipartFile(method, chatId, fieldName, filePath, extra = {}) {
    const formData = new FormData();
    formData.set("chat_id", String(chatId));

    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined && value !== null) {
        formData.set(key, typeof value === "string" ? value : JSON.stringify(value));
      }
    }

    const fileBuffer = await fs.readFile(filePath);
    const fileBlob = new Blob([fileBuffer]);
    formData.set(fieldName, fileBlob, path.basename(filePath));

    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: "POST",
      body: formData
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      const description = data.description || `Telegram API file upload failed with status ${response.status}`;
      throw new Error(description);
    }

    return data.result;
  }

  return {
    callTelegram,
    sendMessage(chatId, text, extra = {}) {
      return callTelegram("sendMessage", {
        chat_id: chatId,
        text,
        ...extra
      });
    },
    async sendLongMessage(chatId, text, extra = {}) {
      const chunks = splitMessage(text);

      for (let index = 0; index < chunks.length; index += 1) {
        const chunk = chunks[index];
        await callTelegram("sendMessage", {
          chat_id: chatId,
          text: chunk,
          ...(index === 0 ? extra : {})
        });
      }
    },
    sendTyping(chatId) {
      return callTelegram("sendChatAction", {
        chat_id: chatId,
        action: "typing"
      });
    },
    editMessageText(chatId, messageId, text, extra = {}) {
      return callTelegram("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...extra
      });
    },
    answerCallbackQuery(callbackQueryId, text = "") {
      return callTelegram("answerCallbackQuery", {
        callback_query_id: callbackQueryId,
        text: text || undefined
      });
    },
    sendDocumentFile(chatId, filePath, extra = {}) {
      return sendMultipartFile("sendDocument", chatId, "document", filePath, extra);
    },
    sendPhotoFile(chatId, filePath, extra = {}) {
      return sendMultipartFile("sendPhoto", chatId, "photo", filePath, extra);
    },
    setMyCommands(commands, extra = {}) {
      return callTelegram("setMyCommands", {
        commands,
        ...extra
      });
    },
    deleteMyCommands(extra = {}) {
      return callTelegram("deleteMyCommands", extra);
    },
    deleteWebhook(dropPendingUpdates = false) {
      return callTelegram("deleteWebhook", {
        drop_pending_updates: dropPendingUpdates
      });
    },
    getUpdates(offset, timeoutSeconds = 30, extra = {}) {
      return callTelegram("getUpdates", {
        offset,
        timeout: timeoutSeconds,
        ...extra
      });
    }
  };
}

export class TelegramQuizBot {
  constructor({ telegramToken, questionCount = DEFAULT_QUESTION_COUNT }) {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("OPENAI_API_KEY is required for Telegram bot mode.");
    }
    if (!process.env.TINYFISH_API_KEY) {
      throw new Error("TINYFISH_API_KEY is required for Telegram bot mode.");
    }
    if (!process.env.SUPABASE_URL || !(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY)) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY are required for Telegram bot mode.");
    }

    this.telegram = createTelegramClient(telegramToken);
    this.questionCount = questionCount;
    this.openaiClient = new OpenAI();
    this.progressStore = createProgressStore();
    this.sessions = new Map();
    this.supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY,
      {
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
  }

  async start() {
    let offset = 0;
    await this.telegram.deleteWebhook();
    console.log("Telegram bot polling started.");

    while (true) {
      try {
        const updates = await this.telegram.getUpdates(offset, 30, {
          allowed_updates: ["message", "callback_query"],
        });
        for (const update of updates) {
          offset = update.update_id + 1;
          await this.#handleUpdate(update);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes("409")) {
          console.error("Telegram polling error: another webhook or long-polling worker is already using this bot token.");
        } else {
          console.error(`Telegram polling error: ${message}`);
        }
        await delay(2000);
      }
    }
  }

  async #sendMessage(chatId, text, extra = {}) {
    await this.telegram.sendLongMessage(chatId, text, extra);
  }

  async #handleUpdate(update) {
    if (update.callback_query) {
      await this.#handleCallbackQuery(update.callback_query);
      return;
    }

    const message = update.message;
    if (!message?.chat?.id || typeof message.text !== "string") {
      return;
    }

    const chatId = String(message.chat.id);
    const text = message.text.trim();

    if (/^\/start(?:@\w+)?$/i.test(text) || /^\/help(?:@\w+)?$/i.test(text)) {
      await this.#sendMessage(chatId, helpText());
      return;
    }

    if (/^\/stop(?:@\w+)?$/i.test(text)) {
      this.sessions.delete(chatId);
      await this.#sendMessage(chatId, "Stopped the current quiz session.");
      return;
    }

    if (/^\/report(?:@\w+)?/i.test(text)) {
      const topic = commandArgument(text, "report") || null;
      const report = await this.progressStore.buildReport({
        learnerId: this.#learnerId(chatId),
        topic,
      });
      await this.#sendMessage(chatId, formatReport(report));
      return;
    }

    if (/^\/calendar(?:@\w+)?$/i.test(text)) {
      const connectUrl = calendarConnectUrl(chatId);
      if (!connectUrl) {
        await this.#sendMessage(chatId, "SUPABASE_URL is not configured, so I cannot generate a calendar connect link.");
        return;
      }

      await this.#sendMessage(
        chatId,
        [
          "Connect Google Calendar",
          "",
          "Open this link to authorize Live&Learn to read your calendar availability and create review events:",
          connectUrl,
        ].join("\n"),
      );
      return;
    }

    if (/^\/quiz(?:@\w+)?/i.test(text)) {
      await this.#startQuizSetup(chatId);
      return;
    }

    const session = this.sessions.get(chatId);
    if (!session) {
      await this.#sendMessage(chatId, "No active quiz session. Start one with /quiz.");
      return;
    }

    if (session.mode === "setup") {
      await this.#handleSetupText(session, text);
      return;
    }

    if (session.busy) {
      await this.#sendMessage(chatId, "Still processing the previous step. Send your answer again in a moment.");
      return;
    }

    session.busy = true;
    try {
      await this.#handleAnswer(session, text);
    } finally {
      if (this.sessions.get(chatId) === session) {
        session.busy = false;
      }
    }
  }

  async #handleCallbackQuery(callbackQuery) {
    const chatId = String(callbackQuery.message?.chat?.id || "");
    const data = String(callbackQuery.data || "");
    if (!chatId || !data.startsWith("quiz:")) {
      await this.telegram.answerCallbackQuery(callbackQuery.id);
      return;
    }

    const session = this.sessions.get(chatId);
    if (!session || session.mode !== "setup") {
      await this.telegram.answerCallbackQuery(callbackQuery.id, "This setup has expired. Send /quiz again.");
      return;
    }

    if (data === "quiz:use_previous") {
      if (!session.previousTopic) {
        await this.telegram.answerCallbackQuery(callbackQuery.id, "No previous topic is available.");
        return;
      }
      session.topic = session.previousTopic;
      session.setupState = "awaiting_question_count";
      await this.telegram.answerCallbackQuery(callbackQuery.id);
      await this.#sendMessage(
        chatId,
        questionCountText(session.topic),
        { reply_markup: inlineKeyboard([QUESTION_COUNT_OPTIONS.map((count) => ({ text: String(count), callback_data: `quiz:qcount:${count}` }))]) },
      );
      return;
    }

    if (data === "quiz:new_topic") {
      session.setupState = "awaiting_new_topic_text";
      await this.telegram.answerCallbackQuery(callbackQuery.id);
      await this.#sendMessage(chatId, "Send the new topic you want to study.");
      return;
    }

    if (data.startsWith("quiz:qcount:")) {
      const count = Number(data.split(":").at(-1));
      if (!Number.isFinite(count) || count <= 0 || !session.topic) {
        await this.telegram.answerCallbackQuery(callbackQuery.id, "Invalid question count.");
        return;
      }
      await this.telegram.answerCallbackQuery(callbackQuery.id);
      await this.#startQuiz(chatId, session.topic, count);
      return;
    }

    await this.telegram.answerCallbackQuery(callbackQuery.id);
  }

  async #handleSetupText(session, text) {
    if (session.setupState !== "awaiting_new_topic_text") {
      await this.#sendMessage(session.chatId, "Use the buttons to continue setup, or send /stop.");
      return;
    }

    session.topic = text;
    session.setupState = "awaiting_question_count";
    await this.#sendMessage(
      session.chatId,
      questionCountText(session.topic),
      { reply_markup: inlineKeyboard([QUESTION_COUNT_OPTIONS.map((count) => ({ text: String(count), callback_data: `quiz:qcount:${count}` }))]) },
    );
  }

  async #startQuizSetup(chatId) {
    const previousTopic = await this.#lookupPreviousTopic(chatId);
    this.sessions.set(chatId, {
      chatId,
      mode: "setup",
      setupState: previousTopic ? "awaiting_topic_choice" : "awaiting_new_topic_text",
      previousTopic,
      topic: null,
      busy: false,
    });

    if (!previousTopic) {
      await this.#sendMessage(chatId, topicChoiceText(null));
      return;
    }

    await this.#sendMessage(
      chatId,
      topicChoiceText(previousTopic),
      {
        reply_markup: inlineKeyboard([
          [
            { text: `Use "${previousTopic}"`, callback_data: "quiz:use_previous" },
            { text: "New topic", callback_data: "quiz:new_topic" },
          ],
        ]),
      },
    );
  }

  async #startQuiz(chatId, topic, questionCount) {
    const engine = this.#createEngine(chatId);
    const state = {
      topic,
      domain: inferDomain(topic, null),
      learner_id: this.#learnerId(chatId),
      asked_questions: [],
      turn_history: [],
      correct_streak: 0,
    };

    await this.#sendMessage(chatId, `Starting quiz for "${topic}" with ${questionCount} question(s). Building questions now...`);
    const context = await engine.buildQuestionContext(state);
    const questionQueue = await engine.generateQuestionSet(state, context, questionCount);

    const session = {
      chatId,
      mode: "quiz",
      learnerId: this.#learnerId(chatId),
      engine,
      state,
      questionQueue,
      currentIndex: 0,
      pendingRemediations: [],
      busy: false,
    };

    this.sessions.set(chatId, session);
    await this.#sendMessage(chatId, formatQuestion(questionQueue[0], 1, questionQueue.length));
  }

  async #handleAnswer(session, answerText) {
    const { chatId, engine, state, questionQueue } = session;
    const question = questionQueue[session.currentIndex];
    const evaluation = await engine.evaluateAnswer(question, answerText);

    await this.#sendMessage(chatId, formatEvaluation(evaluation));

    if (evaluation.verdict === "correct") {
      state.correct_streak += 1;
    } else {
      state.correct_streak = 0;
      const remediationState = {
        topic: state.topic,
        domain: state.domain,
      };
      const queuedTask = engine.buildRemediationContext(remediationState, question, evaluation);
      session.pendingRemediations.push({
        turnNumber: session.currentIndex + 1,
        question,
        evaluation,
        promise: queuedTask,
      });
      await this.#sendMessage(chatId, `Queued remediation for Turn ${session.currentIndex + 1}. Moving on.`);
    }

    state.turn_history.push({
      question: question.stem,
      verdict: evaluation.verdict,
      misconception_tags: evaluation.misconception_tags || [],
    });
    state.asked_questions.push(question.stem);

    await this.progressStore.appendAttempt({
      learner_id: session.learnerId,
      topic: state.topic,
      timestamp: new Date().toISOString(),
      question: question.stem,
      answer_text: answerText,
      verdict: evaluation.verdict,
      score: Number(evaluation.score || 0),
      misconception_tags: evaluation.misconception_tags || [],
      missing_points: evaluation.missing_points || [],
      source_urls: question.source_urls || [],
      microlesson_used: evaluation.verdict !== "correct",
      microlesson_source: evaluation.verdict !== "correct" ? "tinyfish" : null,
      metadata: {
        generation_model: process.env.AILEARN_GENERATION_MODEL || "gpt-4.1",
        telegram_chat_id: chatId,
      },
    });

    session.currentIndex += 1;
    if (session.currentIndex < questionQueue.length) {
      await this.#sendMessage(
        chatId,
        formatQuestion(questionQueue[session.currentIndex], session.currentIndex + 1, questionQueue.length),
      );
      return;
    }

    await this.#finalizeSession(session);
  }

  async #finalizeSession(session) {
    const { chatId, engine, state, pendingRemediations } = session;
    await this.#sendMessage(chatId, "Quiz complete. Finalizing your remediation summary...");

    if (pendingRemediations.length > 0) {
      const settledRemediations = await Promise.allSettled(
        pendingRemediations.map((entry) => entry.promise),
      );

      const successfulEntries = [];
      for (let index = 0; index < settledRemediations.length; index += 1) {
        const result = settledRemediations[index];
        const entry = pendingRemediations[index];
        if (result.status === "fulfilled") {
          successfulEntries.push({
            turnNumber: entry.turnNumber,
            question: entry.question,
            evaluation: entry.evaluation,
            context: result.value,
          });
        }
      }

      if (successfulEntries.length > 0) {
        const consolidatedLesson = await engine.buildConsolidatedMicroLesson(state, successfulEntries);
        await this.#sendMessage(chatId, formatConsolidatedMicroLesson(consolidatedLesson));
      }
    }

    const report = await this.progressStore.buildReport({
      learnerId: session.learnerId,
      topic: state.topic,
    });
    await this.progressStore.saveReport(report);
    await this.#sendMessage(chatId, formatReport(report));
    await this.#sendMessage(chatId, `Finished "${state.topic}". Start another with /quiz.`);
    this.sessions.delete(chatId);
  }

  async #lookupPreviousTopic(chatId) {
    const studyNotesTable = process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes";
    const attemptsTable = process.env.SUPABASE_QUIZ_ATTEMPTS_TABLE || "quiz_attempts";

    const { data: noteRows, error: noteError } = await this.supabase
      .from(studyNotesTable)
      .select("topic, created_at")
      .eq("telegram_chat_id", chatId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (noteError) {
      throw new Error(`Supabase read failed for ${studyNotesTable}: ${noteError.message}`);
    }
    if (noteRows?.[0]?.topic) {
      return noteRows[0].topic;
    }

    const { data: attemptRows, error: attemptError } = await this.supabase
      .from(attemptsTable)
      .select("topic, created_at, metadata")
      .eq("metadata->>telegram_chat_id", chatId)
      .order("created_at", { ascending: false })
      .limit(1);

    if (attemptError) {
      throw new Error(`Supabase read failed for ${attemptsTable}: ${attemptError.message}`);
    }

    return attemptRows?.[0]?.topic || null;
  }

  #createEngine(chatId) {
    return new LiveLearnEngine({
      openaiClient: this.openaiClient,
      generationModel: process.env.AILEARN_GENERATION_MODEL || "gpt-4.1",
      retrieval: new NotesContextProvider({
        telegramChatId: chatId,
        studyNotesTable: process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes",
      }),
      remediation: new TinyFishRemediationProvider({
        telegramChatId: chatId,
        studyNotesTable: process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes",
      }),
    });
  }

  #learnerId(chatId) {
    return `telegram:${chatId}`;
  }
}

export async function runTelegramBot() {
  const telegramToken = process.env.TELEGRAM_BOT_KEY;
  if (!telegramToken) {
    throw new Error("TELEGRAM_BOT_KEY is required for Telegram bot mode.");
  }

  const bot = new TelegramQuizBot({ telegramToken });
  await bot.start();
}
