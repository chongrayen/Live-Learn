import { formatRecapMessage, formatResearchMessage, formatStreakMessage, formatTopicHistoryMessage, formatTopicListMessage } from "./formatter.js";
import { buildResearchArtifacts } from "./research-artifacts.js";
import { renderVisualStudyPack } from "./visual-renderer.js";
import { ASSISTANT_STYLES, DEFAULT_ASSISTANT_STYLE_ID, getAssistantStyle } from "./assistant-styles.js";
import { createQuizManager } from "./quiz-manager.js";

const TOPIC_PREFIX_PATTERNS = [
  /^give me a crash course on\s+/i,
  /^give me a quickstart on\s+/i,
  /^give me a quick start on\s+/i,
  /^give me a bite[- ]sized lesson on\s+/i,
  /^give me a microlearning lesson on\s+/i,
  /^teach me indepth about\s+/i,
  /^teach me indepth\s+/i,
  /^teach me in depth about\s+/i,
  /^teach me in depth\s+/i,
  /^teach me a lot about\s+/i,
  /^teach me alot about\s+/i,
  /^teach me about\s+/i,
  /^teach me\s+/i,
  /^give me an indepth lesson on\s+/i,
  /^give me an in depth lesson on\s+/i,
  /^give me a deep lesson on\s+/i,
  /^explain\s+/i,
  /^tell me about\s+/i,
  /^i want to learn a lot about\s+/i,
  /^i want to learn alot about\s+/i,
  /^i want to learn about\s+/i,
  /^i want to learn\s+/i,
  /^help me learn about\s+/i,
  /^help me learn\s+/i,
  /^learn about\s+/i,
  /^study\s+/i
];

function detectLearningContext(text) {
  const normalized = text.toLowerCase();
  const context = {
    requestedStyle: "standard",
    availableMinutes: null
  };

  const minuteMatch = normalized.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/);
  if (minuteMatch) {
    context.availableMinutes = Number(minuteMatch[1]);
  }

  const hourMatch = normalized.match(/(\d+)\s*(h|hr|hrs|hour|hours)\b/);
  if (!context.availableMinutes && hourMatch) {
    context.availableMinutes = Number(hourMatch[1]) * 60;
  }

  if (/\b(quick|brief|short|fast|summary|summarize|tl;dr|tldr)\b/.test(normalized)) {
    context.requestedStyle = "quick";
  }

  if (/\b(quickstart|quick start|crash course|bite[- ]sized|microlearning|primer|overview|skim)\b/.test(normalized)) {
    context.requestedStyle = "quick";
  }

  if (/\b(deep dive|detailed|in depth|indepth|thorough|comprehensive|a lot|alot|long lesson|deep lesson|intense|rigorous|masterclass|advanced)\b/.test(normalized)) {
    context.requestedStyle = "detailed";
  }

  if (context.availableMinutes !== null) {
    if (context.availableMinutes <= 5) {
      context.requestedStyle = "quick";
    } else if (context.availableMinutes <= 10 && context.requestedStyle === "standard") {
      context.requestedStyle = "quick";
    } else if (context.availableMinutes >= 20 && context.requestedStyle === "standard") {
      context.requestedStyle = "detailed";
    }
  }

  return context;
}

function stripTopicPrefixes(text) {
  let topic = text.trim();

  for (const pattern of TOPIC_PREFIX_PATTERNS) {
    topic = topic.replace(pattern, "");
  }

  return topic
    .replace(/^@\w+\b/gi, "")
    .replace(/\bi have \d+\s*(m|min|mins|minute|minutes)\b/gi, "")
    .replace(/\bi have \d+\s*(h|hr|hrs|hour|hours)\b/gi, "")
    .replace(/\bi need (a )?(quick|brief|short|fast|quickstart|quick start|crash course|bite[- ]sized|microlearning)\b/gi, "")
    .replace(/\b(indepth|in depth|deep dive|detailed|thorough|comprehensive|a lot|alot|intense|rigorous)\b/gi, "")
    .replace(/\b(primer|overview|skim|masterclass|advanced)\b/gi, "")
    .replace(/\b(can you|could you|please)\b/gi, "")
    .replace(/\bfor me\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[,.:;\- ]+|[,.:;\- ]+$/g, "")
    .trim();
}

function parseLearningRequest(text) {
  const trimmed = text.trim();

  if (!trimmed) {
    return { topic: "", learningContext: detectLearningContext(trimmed) };
  }

  let body = trimmed;

  if (trimmed.startsWith("/learn")) {
    body = trimmed.slice("/learn".length).trim();
    body = body.replace(/^@\w+\b/, "").trim();
  } else if (trimmed.startsWith("/")) {
    return { topic: "", learningContext: detectLearningContext(trimmed) };
  }

  return {
    topic: stripTopicPrefixes(body),
    learningContext: detectLearningContext(trimmed)
  };
}

function parseCommandArgument(text, command) {
  const trimmed = text.trim();
  const prefix = `/${command}`;

  if (!trimmed.startsWith(prefix)) {
    return "";
  }

  return trimmed
    .slice(prefix.length)
    .trim()
    .replace(/^@\w+\b/, "")
    .trim();
}

function normalizeCommandText(text) {
  return text.trim().replace(/^\/([a-z_]+)@\w+\b/i, "/$1");
}

function buildHelpText() {
  return [
    "Live Learn Bot Commands",
    "",
    "/start - Welcome message and quick intro",
    "/help - Show this help menu",
    "/learn <topic> - Search the web with TinyFish and return deep study notes",
    "/quiz [topic] - Start a quiz using your saved notes or a new topic",
    "/cancel - Stop your active search",
    "/stop - Stop the current quiz session",
    "/recap <topic> - Get a quick recap of a saved topic",
    "/report [topic] - Show your quiz progress report",
    "/style - Choose how your assistant speaks",
    "/streak - Check your learning streak and quiz counts",
    "/calendar - Connect Google Calendar for nudges",
    "/scan_now - Run the calendar slot scan for this chat",
    "/topics - List your previously saved topics",
    "",
    "You can also send plain text directly.",
    "Examples:",
    "/learn teach me about machine learning",
    "/quiz transformers",
    "I have 5 mins to learn about neural networks",
    "Give me a deep university-level breakdown of reinforcement learning",
    "",
    "What you will get:",
    "- a clear high-level overview",
    "- rich, high-level study notes",
    "- follow-up quiz questions with remediation",
    "- polished visual study materials in PDF and JPEG when available",
    "- curated source links when available"
  ].join("\n");
}

export function createBot({ telegramClient, tinyfishClient, notesStore, visualAssetStore, quizConfig = {} }) {
  const HEARTBEAT_INTERVAL_MS = 30000;
  const TOPIC_NAV_PREFIX = "topicnav";
  const STYLE_PICK_PREFIX = "stylepick";
  const activeSearches = new Map();
  const stylePreferences = new Map();
  const quizManager = createQuizManager({
    telegramClient,
    notesStore,
    ...quizConfig
  });

  function getSearchKey(chatId, userId) {
    return `${chatId}:${userId || "anon"}`;
  }

  function buildStyleKeyboard() {
    const rows = [];
    for (let index = 0; index < ASSISTANT_STYLES.length; index += 2) {
      rows.push(
        ASSISTANT_STYLES.slice(index, index + 2).map((style) => ({
          text: style.label,
          callback_data: `${STYLE_PICK_PREFIX}:${style.id}`
        }))
      );
    }
    return { inline_keyboard: rows };
  }

  function formatStylePickerMessage(currentStyleId = DEFAULT_ASSISTANT_STYLE_ID) {
    const currentStyle = getAssistantStyle(currentStyleId);
    return [
      "Choose Your Assistant Mode",
      "",
      `Current mode: ${currentStyle.label}`,
      "",
      ...ASSISTANT_STYLES.map((style) => `- ${style.label}: ${style.tagline}`),
      "",
      "Tap a button below to switch modes.",
      "You can also use /style strict_teacher, /style calm_coach, /style casual_buddy, /style storyteller, or /style cowboy."
    ].join("\n");
  }

  function formatStyleFallbackText(currentStyleId = DEFAULT_ASSISTANT_STYLE_ID) {
    const currentStyle = getAssistantStyle(currentStyleId);
    return [
      `Choose Your Assistant Mode`,
      ``,
      `Current mode: ${currentStyle.label}`,
      ...ASSISTANT_STYLES.map((style) => `- ${style.label}: ${style.tagline}`),
      ``,
      `Reply with /style and tap a button when available.`
    ].join("\n");
  }

  async function getUserStyle(chatId, userId) {
    const key = getSearchKey(chatId, userId);
    if (stylePreferences.has(key)) {
      return getAssistantStyle(stylePreferences.get(key));
    }

    try {
      const preference = await notesStore.getUserPreference({
        telegramChatId: chatId,
        telegramUserId: userId
      });
      const styleId = preference?.assistant_style || DEFAULT_ASSISTANT_STYLE_ID;
      stylePreferences.set(key, styleId);
      return getAssistantStyle(styleId);
    } catch (error) {
      console.error(`Style lookup failed for "${key}": ${error.message}`);
      return getAssistantStyle(DEFAULT_ASSISTANT_STYLE_ID);
    }
  }

  async function saveUserStyle(chatId, userId, styleId) {
    const key = getSearchKey(chatId, userId);
    stylePreferences.set(key, styleId);

    try {
      await notesStore.saveUserPreference({
        telegramChatId: chatId,
        telegramUserId: userId,
        assistantStyle: styleId
      });
    } catch (error) {
      console.error(`Style save failed for "${key}": ${error.message}`);
    }
  }

  async function reply(chatId, text) {
    return telegramClient.sendLongMessage(chatId, text);
  }

  async function replyHtml(chatId, html) {
    return telegramClient.sendLongMessage(chatId, html, {
      parse_mode: "HTML"
    });
  }

  function buildTopicKeyboard(index, totalCount) {
    return {
      inline_keyboard: [[
        {
          text: "⬅️ Prev",
          callback_data: `${TOPIC_NAV_PREFIX}:${Math.max(0, index - 1)}`
        },
        {
          text: `${index + 1}/${totalCount}`,
          callback_data: `${TOPIC_NAV_PREFIX}:noop`
        },
        {
          text: "Next ➡️",
          callback_data: `${TOPIC_NAV_PREFIX}:${Math.min(totalCount - 1, index + 1)}`
        }
      ]]
    };
  }

  async function loadTopicRecords(chatId, userId) {
    return notesStore.listTopicGroups({
      telegramChatId: chatId,
      telegramUserId: userId,
      limit: 100
    });
  }

  async function sendTopicPage(chatId, userId, index) {
    const records = await loadTopicRecords(chatId, userId);

    if (!records.length) {
      return reply(chatId, "No saved topics yet. Use /learn first, then come back to /topics.");
    }

    const boundedIndex = Math.max(0, Math.min(index, records.length - 1));
    const message = formatTopicHistoryMessage(records[boundedIndex], boundedIndex, records.length);

    return telegramClient.sendMessage(chatId, message, {
      parse_mode: "HTML",
      reply_markup: buildTopicKeyboard(boundedIndex, records.length)
    });
  }

  async function sendTopicList(chatId, userId) {
    const records = await loadTopicRecords(chatId, userId);
    return replyHtml(chatId, formatTopicListMessage(records));
  }

  async function sendStylePicker(chatId, userId) {
    const currentStyle = await getUserStyle(chatId, userId);
    try {
      return await telegramClient.sendMessage(chatId, formatStylePickerMessage(currentStyle.id), {
        reply_markup: buildStyleKeyboard()
      });
    } catch (error) {
      console.error(`Style picker send failed for "${chatId}:${userId}": ${error.message}`);
      return reply(chatId, formatStyleFallbackText(currentStyle.id));
    }
  }

  async function handleTopicNavigation(callbackQuery) {
    const chatId = callbackQuery.message?.chat?.id;
    const messageId = callbackQuery.message?.message_id;
    const userId = callbackQuery.from?.id;
    const data = callbackQuery.data || "";

    if (!chatId || !messageId) {
      return;
    }

    const [, target] = data.split(":");

    if (target === "noop") {
      await telegramClient.answerCallbackQuery(callbackQuery.id);
      return;
    }

    const index = Number(target);
    const records = await loadTopicRecords(chatId, userId);

    if (!records.length) {
      await telegramClient.answerCallbackQuery(callbackQuery.id, "No saved topics found.");
      return;
    }

    const boundedIndex = Number.isFinite(index)
      ? Math.max(0, Math.min(index, records.length - 1))
      : 0;

    const text = formatTopicHistoryMessage(records[boundedIndex], boundedIndex, records.length);

    await telegramClient.editMessageText(chatId, messageId, text, {
      parse_mode: "HTML",
      reply_markup: buildTopicKeyboard(boundedIndex, records.length)
    });
    await telegramClient.answerCallbackQuery(callbackQuery.id);
  }

  async function handleStyleSelection(callbackQuery) {
    const chatId = callbackQuery.message?.chat?.id;
    const messageId = callbackQuery.message?.message_id;
    const userId = callbackQuery.from?.id;
    const [, styleId] = String(callbackQuery.data || "").split(":");

    if (!chatId || !messageId || !styleId) {
      return;
    }

    const style = getAssistantStyle(styleId);
    await saveUserStyle(chatId, userId, style.id);

    try {
      await telegramClient.editMessageText(chatId, messageId, formatStylePickerMessage(style.id), {
        reply_markup: buildStyleKeyboard()
      });
      await telegramClient.answerCallbackQuery(callbackQuery.id, `Switched to ${style.label}`);
      await reply(chatId, `${style.label} mode is now active.\n${style.recapTone}`);
    } catch (error) {
      console.error(`Style selection UI update failed for "${chatId}:${userId}": ${error.message}`);
      await telegramClient.answerCallbackQuery(callbackQuery.id, `Switched to ${style.label}`);
      await reply(chatId, `${style.label} mode is now active. ${style.recapTone}`);
    }
  }

  async function handleStyle(chatId, userId, styleArgument = "") {
    const normalized = styleArgument.trim().toLowerCase();

    if (!normalized) {
      return sendStylePicker(chatId, userId);
    }

    const matchedStyle = ASSISTANT_STYLES.find((style) =>
      style.id === normalized
      || style.label.toLowerCase() === normalized
      || style.shortLabel.toLowerCase() === normalized
    );

    if (!matchedStyle) {
      return reply(
        chatId,
        `Unknown style "${styleArgument}". Try /style and tap a button, or use one of: strict_teacher, calm_coach, casual_buddy, storyteller, cowboy.`
      );
    }

    await saveUserStyle(chatId, userId, matchedStyle.id);
    return reply(chatId, `${matchedStyle.label} mode is now active.\n${matchedStyle.recapTone}`);
  }

  function startHeartbeat(chatId, topic) {
    let tickCount = 0;
    let stopped = false;
    let sending = false;

    const intervalId = setInterval(async () => {
      if (stopped || sending) {
        return;
      }

      sending = true;
      tickCount += 1;

      try {
        await reply(
          chatId,
          `Heartbeat: still researching "${topic}" (${tickCount * 30}s elapsed).`
        );
      } catch (error) {
        console.error(`Heartbeat failed for "${topic}": ${error.message}`);
      } finally {
        sending = false;
      }
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      stopped = true;
      clearInterval(intervalId);
    };
  }

  async function processTopic(chatId, userId, topic, originalRequestText, learningContext, searchState) {
    const research = await tinyfishClient.researchTopic(topic, learningContext, {
      signal: searchState?.abortController?.signal,
      assistantStyle: getAssistantStyle(searchState?.assistantStyleId),
      onRunId: (runId) => {
        if (searchState) {
          searchState.runId = runId;
        }
      }
    });
    research.assistantStyle = searchState?.assistantStyleId || DEFAULT_ASSISTANT_STYLE_ID;
    let renderedVisuals = [];
    let visualWarning = "";

    try {
      renderedVisuals = await renderVisualStudyPack(topic, research.visuals);
      const uploadedAssets = await visualAssetStore.uploadVisualAssets(topic, renderedVisuals);
      research.visualAssets = uploadedAssets;
    } catch (error) {
      console.error(`Visual rendering/upload failed for "${topic}": ${error.message}`);
      visualWarning = `\n\nVisual pack warning: I returned the text notes, but I could not fully render or upload the PDF/JPEG visuals yet. ${error.message}`;
    }

    const artifacts = buildResearchArtifacts({
      topic,
      originalRequestText,
      learningContext,
      research
    });
    let storageWarning = "";

    try {
      await notesStore.saveResearchNote({
        telegramChatId: chatId,
        telegramUserId: userId,
        topic,
        originalRequestText,
        learningContext,
        research,
        artifacts
      });
    } catch (error) {
      console.error(`Notes storage failed for "${topic}": ${error.message}`);
      storageWarning = `\n\nStorage warning: ${error.message}`;
    }

    const message = formatResearchMessage(research);
    await replyHtml(chatId, message);

    if (storageWarning || visualWarning) {
      await reply(chatId, `${storageWarning}${visualWarning}`.trim());
    }

    try {
      for (const visual of renderedVisuals) {
        await telegramClient.sendPhotoFile(chatId, visual.jpgPath, {
          caption: `${visual.title}\n${visual.explanation || "Rendered visual study card."}`
        });
        await telegramClient.sendDocumentFile(chatId, visual.pdfPath, {
          caption: `${visual.title} PDF`
        });
      }
    } catch (error) {
      console.error(`Telegram visual delivery failed for "${topic}": ${error.message}`);
      await reply(chatId, `Visual delivery warning: I created the visual files, but I could not send them in Telegram. ${error.message}`);
    }
  }

  async function handleTopic(chatId, userId, topic, originalRequestText, learningContext) {
    if (!topic) {
      return reply(chatId, "Send /learn <topic> or write naturally, like 'I have 5 mins to learn about transformers'.");
    }

    const assistantStyle = await getUserStyle(chatId, userId);
    const searchKey = getSearchKey(chatId, userId);
    const existingSearch = activeSearches.get(searchKey);
    if (existingSearch) {
      return reply(chatId, `You already have an active search for "${existingSearch.topic}". Use /cancel to stop it before starting a new topic.`);
    }

    await reply(chatId, `Researching "${topic}" now. I will send the learning notes when TinyFish finishes.`);
    const stopHeartbeat = startHeartbeat(chatId, topic);
    const searchState = {
      topic,
      assistantStyleId: assistantStyle.id,
      runId: null,
      cancelled: false,
      abortController: new AbortController(),
      stopHeartbeat
    };
    activeSearches.set(searchKey, searchState);

    void processTopic(chatId, userId, topic, originalRequestText, learningContext, searchState)
      .catch(async (error) => {
        if (searchState.cancelled || error?.name === "AbortError") {
          return;
        }
        await reply(chatId, `I hit an error while researching "${topic}": ${error.message}`);
      })
      .finally(() => {
        stopHeartbeat();
        if (activeSearches.get(searchKey) === searchState) {
          activeSearches.delete(searchKey);
        }
      });
  }

  async function handleStreak(chatId, userId, chatType = "private") {
    try {
      const summary = await notesStore.getStreakSummary({
        telegramChatId: chatId,
        telegramUserId: userId
      });

      const scopeLabel = chatType === "private"
        ? ""
        : "This is your personal streak for this group based on your own interactions.";

      return replyHtml(chatId, formatStreakMessage(summary, { scopeLabel }));
    } catch (error) {
      console.error(`Streak lookup failed for chat "${chatId}": ${error.message}`);
      return reply(chatId, `I could not load your streak yet. ${error.message}`);
    }
  }

  async function handleRecap(chatId, userId, topicQuery) {
    if (!topicQuery) {
      return reply(chatId, "Use /recap <topic>, for example: /recap chicken");
    }

    try {
      const record = await notesStore.findBestTopicGroup({
        telegramChatId: chatId,
        telegramUserId: userId,
        query: topicQuery
      });

      if (!record) {
        return reply(chatId, `I could not find a saved topic close to "${topicQuery}". Use /topics to see your saved topics.`);
      }

      return replyHtml(chatId, formatRecapMessage(record));
    } catch (error) {
      console.error(`Recap lookup failed for chat "${chatId}": ${error.message}`);
      return reply(chatId, `I could not load that recap yet. ${error.message}`);
    }
  }

  async function handleCancel(chatId, userId) {
    const searchKey = getSearchKey(chatId, userId);
    const searchState = activeSearches.get(searchKey);

    if (!searchState) {
      return reply(chatId, "You do not have an active search right now. Send /learn <topic> to start one.");
    }

    searchState.cancelled = true;
    activeSearches.delete(searchKey);
    searchState.stopHeartbeat?.();

    let message = "The current search has been stopped. You can send the next topic now.";

    try {
      if (searchState.runId) {
        await tinyfishClient.cancelRun(searchState.runId);
        message = "The current TinyFish search has been cancelled. You can send the next topic now.";
      } else {
        message = "The current search stream has been stopped locally. You can send the next topic now.";
      }
    } catch (error) {
      console.error(`TinyFish cancel failed for "${searchState.topic}": ${error.message}`);
      message = "The local search has been stopped. Upstream cancellation could not be confirmed, but you can send the next topic now.";
    } finally {
      searchState.abortController.abort();
    }

    return reply(chatId, message);
  }

  return {
    async handleUpdate(update) {
      if (update.callback_query?.data?.startsWith(`${STYLE_PICK_PREFIX}:`)) {
        return handleStyleSelection(update.callback_query);
      }

      if (update.callback_query?.data?.startsWith(`${TOPIC_NAV_PREFIX}:`)) {
        return handleTopicNavigation(update.callback_query);
      }

      if (update.callback_query) {
        const handled = await quizManager.handleCallbackQuery(update.callback_query);
        if (handled) {
          return;
        }
      }

      const message = update.message;

      if (!message || typeof message.text !== "string") {
        return;
      }

      const chatId = message.chat.id;
      const chatType = message.chat.type;
      const userId = message.from?.id;
      const text = normalizeCommandText(message.text);

      if (text === "/start") {
        await reply(
          chatId,
          "Welcome to Live Learn.\n\nYou can research with /learn and quiz yourself with /quiz.\n\nBefore we begin, choose your assistant style first."
        );
        return sendStylePicker(chatId, userId);
      }

      if (text === "/help") {
        return reply(chatId, buildHelpText());
      }

      if (await quizManager.handleCommand(text, { chatId, userId })) {
        return;
      }

      if (text === "/streak") {
        return handleStreak(chatId, userId, chatType);
      }

      if (text.startsWith("/style")) {
        const styleArgument = parseCommandArgument(text, "style");
        return handleStyle(chatId, userId, styleArgument);
      }

      if (text === "/cancel") {
        return handleCancel(chatId, userId);
      }

      if (quizManager.hasActiveSession(chatId)) {
        if (text.startsWith("/")) {
          return reply(chatId, "A quiz session is active. Reply to the current question, or use /stop before running other commands.");
        }

        return quizManager.handleMessage(message);
      }

      if (text === "/topics" || text === "/topic") {
        return sendTopicList(chatId, userId);
      }

      if (text.startsWith("/recap")) {
        const topicQuery = parseCommandArgument(text, "recap");
        return handleRecap(chatId, userId, topicQuery);
      }

      if (text.startsWith("/learn")) {
        const request = parseLearningRequest(text);
        return handleTopic(chatId, userId, request.topic, message.text, request.learningContext);
      }

      if (text.startsWith("/")) {
        return reply(chatId, "Unknown command. Use /help to see supported commands.");
      }

      const request = parseLearningRequest(text);
      return handleTopic(chatId, userId, request.topic, message.text, request.learningContext);
    }
  };
}
