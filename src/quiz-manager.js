import OpenAI from "openai";

import { inferDomain } from "./quiz/domainProfiles.js";
import { LiveLearnEngine } from "./quiz/engine.js";
import { NotesContextProvider } from "./quiz/noteContext.js";
import { SupabaseProgressStore } from "./quiz/supabaseProgressStore.js";
import { TinyFishRemediationProvider } from "./quiz/tinyfishRemediation.js";

const DEFAULT_QUESTION_COUNT = Math.max(1, Number(process.env.AILEARN_TELEGRAM_QUESTIONS || 5));
const QUESTION_COUNT_OPTIONS = [3, 5, 10];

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
    question.why_this_now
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
    evaluation.feedback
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

function topicChoiceText(previousTopic) {
  if (!previousTopic) {
    return [
      "No previous topic was found for this chat.",
      "",
      "Send the new topic you want to study."
    ].join("\n");
  }

  return [
    `Use previous topic: "${previousTopic}"?`,
    "",
    "Or choose a new topic."
  ].join("\n");
}

function questionCountText(topic) {
  return [
    `Topic: ${topic}`,
    "",
    "How many questions do you want?"
  ].join("\n");
}

function calendarConnectUrl(chatId, supabaseUrl) {
  if (!supabaseUrl) {
    return null;
  }

  const url = new URL("/functions/v1/google-calendar-oauth-start", supabaseUrl);
  url.searchParams.set("learner_id", `telegram:${chatId}`);
  url.searchParams.set("telegram_chat_id", String(chatId));
  return url.toString();
}

async function runCalendarScanForChat(chatId, { supabaseUrl, cronSecret, dryRun = false } = {}) {
  if (!supabaseUrl) {
    throw new Error("SUPABASE_URL is not configured.");
  }
  if (!cronSecret) {
    throw new Error("CRON_SECRET is not configured.");
  }

  const url = new URL("/functions/v1/calendar-slot-scan", supabaseUrl);
  url.searchParams.set("telegram_chat_id", String(chatId));
  if (dryRun) {
    url.searchParams.set("dry_run", "1");
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cronSecret}`
    }
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Calendar slot scan failed with status ${response.status}`);
  }

  return payload;
}

function formatScanNowResult(payload) {
  const result = Array.isArray(payload?.results) ? payload.results[0] : null;
  if (!result) {
    return "Scan completed, but no matching calendar connection was found for this chat.";
  }

  if (result.outcome === "dry_run_slot" || result.outcome === "sent" || result.outcome === "partial") {
    return [
      `Scan result: ${result.outcome}`,
      result.slotKind ? `Slot kind: ${result.slotKind}` : null,
      `Slot: ${result.scheduledStartIso} -> ${result.scheduledEndIso}`,
      result.telegramSent !== undefined ? `Telegram sent: ${result.telegramSent}` : null
    ].filter(Boolean).join("\n");
  }

  if (result.outcome === "no_slot") {
    return "Scan result: no qualifying free slot was found right now.";
  }

  if (result.outcome === "duplicate_slot") {
    return "Scan result: that free slot was already handled, so no duplicate nudge was created.";
  }

  if (result.outcome === "scan_failed") {
    return `Scan failed: ${result.error || "unknown error"}`;
  }

  return `Scan result: ${result.outcome}`;
}

export function createQuizManager(options) {
  return new QuizManager(options);
}

class QuizManager {
  constructor({
    telegramClient,
    notesStore,
    supabaseUrl,
    supabaseServiceRoleKey,
    supabaseAnonKey = "",
    openaiApiKey,
    generationModel,
    studyNotesTable,
    quizAttemptsTable,
    progressReportsTable,
    cronSecret,
    tinyfishApiKey
  }) {
    this.telegramClient = telegramClient;
    this.notesStore = notesStore;
    this.supabaseUrl = supabaseUrl;
    this.cronSecret = cronSecret;
    this.studyNotesTable = studyNotesTable;
    this.generationModel = generationModel;
    this.tinyfishApiKey = tinyfishApiKey;
    this.sessions = new Map();
    this.openaiClient = openaiApiKey ? new OpenAI({ apiKey: openaiApiKey }) : null;
    this.progressStore = supabaseUrl && (supabaseServiceRoleKey || supabaseAnonKey)
      ? new SupabaseProgressStore({
          url: supabaseUrl,
          key: supabaseServiceRoleKey || supabaseAnonKey,
          tables: {
            attempts: quizAttemptsTable,
            reports: progressReportsTable
          }
        })
      : null;
  }

  hasActiveSession(chatId) {
    return this.sessions.has(String(chatId));
  }

  async handleCallbackQuery(callbackQuery) {
    const data = String(callbackQuery?.data || "");
    if (!data.startsWith("quiz:")) {
      return false;
    }

    const chatId = String(callbackQuery.message?.chat?.id || "");
    if (!chatId) {
      await this.telegramClient.answerCallbackQuery(callbackQuery.id);
      return true;
    }

    const session = this.sessions.get(chatId);
    if (!session || session.mode !== "setup") {
      await this.telegramClient.answerCallbackQuery(callbackQuery.id, "This setup has expired. Send /quiz again.");
      return true;
    }

    if (data === "quiz:use_previous") {
      if (!session.previousTopic) {
        await this.telegramClient.answerCallbackQuery(callbackQuery.id, "No previous topic is available.");
        return true;
      }

      session.topic = session.previousTopic;
      session.setupState = "awaiting_question_count";
      await this.telegramClient.answerCallbackQuery(callbackQuery.id);
      await this.#sendMessage(
        chatId,
        questionCountText(session.topic),
        {
          reply_markup: inlineKeyboard([
            QUESTION_COUNT_OPTIONS.map((count) => ({ text: String(count), callback_data: `quiz:qcount:${count}` }))
          ])
        }
      );
      return true;
    }

    if (data === "quiz:new_topic") {
      session.setupState = "awaiting_new_topic_text";
      await this.telegramClient.answerCallbackQuery(callbackQuery.id);
      await this.#sendMessage(chatId, "Send the new topic you want to study.");
      return true;
    }

    if (data.startsWith("quiz:qcount:")) {
      const count = Number(data.split(":").at(-1));
      if (!Number.isFinite(count) || count <= 0 || !session.topic) {
        await this.telegramClient.answerCallbackQuery(callbackQuery.id, "Invalid question count.");
        return true;
      }

      await this.telegramClient.answerCallbackQuery(callbackQuery.id);
      try {
        await this.#startQuiz(chatId, session.topic, count);
      } catch (error) {
        this.sessions.delete(chatId);
        await this.#sendMessage(chatId, `Unable to start the quiz: ${error instanceof Error ? error.message : String(error)}`);
      }
      return true;
    }

    await this.telegramClient.answerCallbackQuery(callbackQuery.id);
    return true;
  }

  async handleCommand(text, { chatId }) {
    if (/^\/stop(?:@\w+)?$/i.test(text)) {
      this.sessions.delete(String(chatId));
      await this.#sendMessage(chatId, "Stopped the current quiz session.");
      return true;
    }

    if (/^\/report(?:@\w+)?/i.test(text)) {
      if (!this.progressStore) {
        await this.#sendMessage(chatId, "Quiz reporting is unavailable until Supabase is configured.");
        return true;
      }

      const topic = commandArgument(text, "report") || null;
      try {
        const report = await this.progressStore.buildReport({
          learnerId: this.#learnerId(chatId),
          topic
        });
        await this.#sendMessage(chatId, formatReport(report));
      } catch (error) {
        await this.#sendMessage(chatId, `Unable to build the progress report: ${error instanceof Error ? error.message : String(error)}`);
      }
      return true;
    }

    if (/^\/calendar(?:@\w+)?$/i.test(text)) {
      const connectUrl = calendarConnectUrl(chatId, this.supabaseUrl);
      if (!connectUrl) {
        await this.#sendMessage(chatId, "SUPABASE_URL is not configured, so I cannot generate a calendar connect link.");
        return true;
      }

      await this.#sendMessage(
        chatId,
        [
          "Connect Google Calendar",
          "",
          "Open this link to authorize Live&Learn to read your calendar availability for review and quiz nudges:",
          connectUrl
        ].join("\n")
      );
      return true;
    }

    if (/^\/scan(?:_|-)now(?:@\w+)?$/i.test(text)) {
      await this.#sendMessage(chatId, "Running the calendar slot scan for this chat now...");
      try {
        const payload = await runCalendarScanForChat(chatId, {
          supabaseUrl: this.supabaseUrl,
          cronSecret: this.cronSecret
        });
        await this.#sendMessage(chatId, formatScanNowResult(payload));
      } catch (error) {
        await this.#sendMessage(chatId, `Unable to run the calendar scan: ${error instanceof Error ? error.message : String(error)}`);
      }
      return true;
    }

    if (/^\/quiz(?:@\w+)?/i.test(text)) {
      if (!this.#quizConfigured()) {
        await this.#sendMessage(
          chatId,
          "Quiz mode needs OPENAI_API_KEY, TINYFISH_API_KEY, SUPABASE_URL, and SUPABASE_SERVICE_ROLE_KEY."
        );
        return true;
      }

      if (this.hasActiveSession(chatId)) {
        await this.#sendMessage(chatId, "A quiz session is already active. Reply to the current question or use /stop.");
        return true;
      }

      const topic = commandArgument(text, "quiz");
      await this.#startQuizSetup(chatId, topic);
      return true;
    }

    return false;
  }

  async handleMessage(message) {
    const chatId = String(message?.chat?.id || "");
    const text = String(message?.text || "").trim();
    const session = this.sessions.get(chatId);

    if (!session) {
      return false;
    }

    if (session.mode === "setup") {
      await this.#handleSetupText(session, text);
      return true;
    }

    if (session.busy) {
      await this.#sendMessage(chatId, "Still processing the previous step. Send your answer again in a moment.");
      return true;
    }

    session.busy = true;
    try {
      await this.#handleAnswer(session, text);
    } catch (error) {
      await this.#sendMessage(chatId, `Unable to process that answer: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (this.sessions.get(chatId) === session) {
        session.busy = false;
      }
    }

    return true;
  }

  async #sendMessage(chatId, text, extra = {}) {
    await this.telegramClient.sendLongMessage(chatId, text, extra);
  }

  #quizConfigured() {
    return Boolean(
      this.openaiClient &&
      this.progressStore &&
      this.supabaseUrl &&
      this.tinyfishApiKey
    );
  }

  async #startQuizSetup(chatId, initialTopic = "") {
    const topic = String(initialTopic || "").trim();

    if (topic) {
      this.sessions.set(String(chatId), {
        chatId: String(chatId),
        mode: "setup",
        setupState: "awaiting_question_count",
        previousTopic: null,
        topic,
        busy: false
      });

      await this.#sendMessage(
        chatId,
        questionCountText(topic),
        {
          reply_markup: inlineKeyboard([
            QUESTION_COUNT_OPTIONS.map((count) => ({ text: String(count), callback_data: `quiz:qcount:${count}` }))
          ])
        }
      );
      return;
    }

    const previousTopic = await this.#lookupPreviousTopic(chatId);
    this.sessions.set(String(chatId), {
      chatId: String(chatId),
      mode: "setup",
      setupState: previousTopic ? "awaiting_topic_choice" : "awaiting_new_topic_text",
      previousTopic,
      topic: null,
      busy: false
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
            { text: "New topic", callback_data: "quiz:new_topic" }
          ]
        ])
      }
    );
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
      {
        reply_markup: inlineKeyboard([
          QUESTION_COUNT_OPTIONS.map((count) => ({ text: String(count), callback_data: `quiz:qcount:${count}` }))
        ])
      }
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
      correct_streak: 0
    };

    await this.#sendMessage(chatId, `Starting quiz for "${topic}" with ${questionCount} question(s). Building questions now...`);
    const context = await engine.buildQuestionContext(state);
    const questionQueue = await engine.generateQuestionSet(state, context, questionCount || DEFAULT_QUESTION_COUNT);

    const session = {
      chatId: String(chatId),
      mode: "quiz",
      learnerId: this.#learnerId(chatId),
      engine,
      state,
      questionQueue,
      currentIndex: 0,
      pendingRemediations: [],
      busy: false
    };

    this.sessions.set(String(chatId), session);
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
        domain: state.domain
      };
      const queuedTask = engine.buildRemediationContext(remediationState, question, evaluation);
      session.pendingRemediations.push({
        turnNumber: session.currentIndex + 1,
        question,
        evaluation,
        promise: queuedTask
      });
      await this.#sendMessage(chatId, `Queued remediation for Turn ${session.currentIndex + 1}. Moving on.`);
    }

    state.turn_history.push({
      question: question.stem,
      verdict: evaluation.verdict,
      misconception_tags: evaluation.misconception_tags || []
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
        generation_model: this.generationModel,
        telegram_chat_id: String(chatId)
      }
    });

    session.currentIndex += 1;
    if (session.currentIndex < questionQueue.length) {
      await this.#sendMessage(
        chatId,
        formatQuestion(questionQueue[session.currentIndex], session.currentIndex + 1, questionQueue.length)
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
        pendingRemediations.map((entry) => entry.promise)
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
            context: result.value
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
      topic: state.topic
    });
    await this.progressStore.saveReport(report);

    if (this.notesStore?.recordActivity) {
      try {
        await this.notesStore.recordActivity({
          telegramChatId: chatId,
          activityType: "quiz_completed",
          topic: state.topic,
          metadata: {
            attempt_count: state.turn_history.length
          }
        });
      } catch (error) {
        console.error(`Quiz activity save failed for "${state.topic}": ${error.message}`);
      }
    }

    await this.#sendMessage(chatId, formatReport(report));
    await this.#sendMessage(chatId, `Finished "${state.topic}". Start another with /quiz.`);
    this.sessions.delete(String(chatId));
  }

  async #lookupPreviousTopic(chatId) {
    if (this.notesStore?.listResearchNotes) {
      try {
        const rows = await this.notesStore.listResearchNotes({
          telegramChatId: chatId,
          limit: 1
        });
        if (rows?.[0]?.topic) {
          return rows[0].topic;
        }
      } catch (error) {
        console.error(`Topic lookup from notes failed for "${chatId}": ${error.message}`);
      }
    }

    if (this.progressStore) {
      try {
        const attempts = await this.progressStore.getAttempts({
          learnerId: this.#learnerId(chatId)
        });
        return attempts.at(-1)?.topic || null;
      } catch (error) {
        console.error(`Topic lookup from quiz attempts failed for "${chatId}": ${error.message}`);
      }
    }

    return null;
  }

  #createEngine(chatId) {
    return new LiveLearnEngine({
      openaiClient: this.openaiClient,
      generationModel: this.generationModel,
      retrieval: new NotesContextProvider({
        telegramChatId: String(chatId),
        studyNotesTable: this.studyNotesTable
      }),
      remediation: new TinyFishRemediationProvider({
        apiKey: this.tinyfishApiKey,
        telegramChatId: String(chatId),
        studyNotesTable: this.studyNotesTable
      })
    });
  }

  #learnerId(chatId) {
    return `telegram:${chatId}`;
  }
}
