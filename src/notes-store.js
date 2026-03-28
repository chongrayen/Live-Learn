function buildHeaders(serviceRoleKey) {
  return {
    "Content-Type": "application/json",
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Prefer": "return=representation"
  };
}

async function parseResponseBody(response) {
  const text = await response.text();

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function createNoopNotesStore() {
  return {
    enabled: false,
    async saveResearchNote() {
      return null;
    },
    async listResearchNotes() {
      return [];
    },
    async listTopicGroups() {
      return [];
    },
    async findBestTopicGroup() {
      return null;
    },
    async getUserPreference() {
      return null;
    },
    async saveUserPreference() {
      return null;
    },
    async recordActivity() {
      return null;
    },
    async getStreakSummary() {
      return {
        todayLearnSessions: 0,
        todayQuizCompletions: 0,
        totalLearnSessions: 0,
        totalQuizCompletions: 0,
        currentStreakDays: 0,
        longestStreakDays: 0,
        lastActiveDate: null,
        totalActiveDays: 0
      };
    }
  };
}

function createDateKey(date, timeZone = "Asia/Singapore") {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });

  const parts = formatter.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value || "0000";
  const month = parts.find((part) => part.type === "month")?.value || "00";
  const day = parts.find((part) => part.type === "day")?.value || "00";

  return `${year}-${month}-${day}`;
}

function buildStreakSummary(learnRows, activityRows, timeZone = "Asia/Singapore") {
  const learnEvents = (learnRows || []).map((row) => ({
    type: "learn_session",
    createdAt: row.created_at
  }));
  const extraEvents = (activityRows || []).map((row) => ({
    type: row.activity_type || "activity",
    createdAt: row.occurred_at || row.created_at
  }));

  const allEvents = [...learnEvents, ...extraEvents]
    .filter((event) => event.createdAt)
    .map((event) => ({
      ...event,
      dateKey: createDateKey(new Date(event.createdAt), timeZone)
    }));

  const todayKey = createDateKey(new Date(), timeZone);
  const daySet = new Set(allEvents.map((event) => event.dateKey));
  const sortedDays = [...daySet].sort();

  let currentStreakDays = 0;
  const cursor = new Date();
  while (daySet.has(createDateKey(cursor, timeZone))) {
    currentStreakDays += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  let longestStreakDays = 0;
  let previousDay = null;
  let runningStreak = 0;

  for (const day of sortedDays) {
    if (!previousDay) {
      runningStreak = 1;
    } else {
      const previous = new Date(`${previousDay}T00:00:00`);
      previous.setDate(previous.getDate() + 1);
      const expectedNext = createDateKey(previous, timeZone);
      runningStreak = expectedNext === day ? runningStreak + 1 : 1;
    }

    longestStreakDays = Math.max(longestStreakDays, runningStreak);
    previousDay = day;
  }

  return {
    todayLearnSessions: allEvents
      .filter((event) => event.type === "learn_session")
      .filter((event) => event.dateKey === todayKey).length,
    todayQuizCompletions: allEvents
      .filter((event) => event.type === "quiz_completed")
      .filter((event) => event.dateKey === todayKey).length,
    totalLearnSessions: allEvents.filter((event) => event.type === "learn_session").length,
    totalQuizCompletions: allEvents.filter((event) => event.type === "quiz_completed").length,
    currentStreakDays,
    longestStreakDays,
    lastActiveDate: sortedDays.length ? sortedDays[sortedDays.length - 1] : null,
    totalActiveDays: daySet.size
  };
}

function isMissingTableError(error) {
  return /PGRST205|schema cache|Could not find the table/i.test(error.message);
}

function singularizeWord(word) {
  const value = String(word || "").toLowerCase();

  if (value.endsWith("ies") && value.length > 3) {
    return `${value.slice(0, -3)}y`;
  }

  if (value.endsWith("es") && value.length > 3) {
    return value.slice(0, -2);
  }

  if (value.endsWith("s") && !value.endsWith("ss") && value.length > 2) {
    return value.slice(0, -1);
  }

  return value;
}

function normalizeTopicForGrouping(topic) {
  return String(topic || "")
    .toLowerCase()
    .trim()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .replace(/\s+/g, " ");
}

function buildTopicVariants(topic) {
  const normalized = normalizeTopicForGrouping(topic);
  const stemmed = normalized
    .split(" ")
    .filter(Boolean)
    .map(singularizeWord)
    .join(" ");

  return {
    normalized,
    stemmed
  };
}

function mergeOutlineItems(items) {
  const merged = new Map();

  for (const item of items || []) {
    const title = String(item?.title || "").trim();
    if (!title) {
      continue;
    }

    const key = title.toLowerCase();
    const existing = merged.get(key);
    const pointCount = Number(item?.point_count || 0);

    if (!existing || pointCount > existing.point_count) {
      merged.set(key, {
        title,
        point_count: pointCount
      });
    }
  }

  return [...merged.values()].slice(0, 10);
}

function deriveTopicGroups(rows) {
  const groups = new Map();

  for (const row of rows || []) {
    const key = normalizeTopicForGrouping(row.topic);
    if (!key) {
      continue;
    }

    if (!groups.has(key)) {
      groups.set(key, {
        topic: row.topic,
        normalized_topic: key,
        requested_style: row.requested_style,
        available_minutes: row.available_minutes,
        overview: row.overview,
        study_summary: row.study_summary,
        note_outline: Array.isArray(row.note_outline) ? row.note_outline : [],
        next_topics: Array.isArray(row.next_topics) ? [...row.next_topics] : [],
        session_count: 0,
        first_created_at: row.created_at,
        last_created_at: row.created_at
      });
    }

    const group = groups.get(key);
    group.session_count += 1;

    if (row.created_at < group.first_created_at) {
      group.first_created_at = row.created_at;
    }

    if (row.created_at >= group.last_created_at) {
      group.topic = row.topic || group.topic;
      group.requested_style = row.requested_style;
      group.available_minutes = row.available_minutes;
      group.overview = row.overview;
      group.study_summary = row.study_summary;
      group.note_outline = Array.isArray(row.note_outline) ? row.note_outline : group.note_outline;
      group.last_created_at = row.created_at;
    }

    group.next_topics = [...new Set([
      ...group.next_topics,
      ...(Array.isArray(row.next_topics) ? row.next_topics : [])
    ])].slice(0, 10);
  }

  return [...groups.values()]
    .map((group) => ({
      ...group,
      note_outline: mergeOutlineItems(group.note_outline),
      session_label: group.session_count === 1 ? "1 session" : `${group.session_count} sessions`
    }))
    .sort((a, b) => String(b.last_created_at).localeCompare(String(a.last_created_at)));
}

function scoreTopicMatch(query, group) {
  const queryVariants = buildTopicVariants(query);
  const groupVariants = buildTopicVariants(group.topic || group.normalized_topic || "");

  if (!queryVariants.normalized || !groupVariants.normalized) {
    return -1;
  }

  if (queryVariants.normalized === groupVariants.normalized) {
    return 100;
  }

  if (queryVariants.stemmed && queryVariants.stemmed === groupVariants.stemmed) {
    return 95;
  }

  if (groupVariants.normalized.includes(queryVariants.normalized)) {
    return 80;
  }

  if (queryVariants.normalized.includes(groupVariants.normalized)) {
    return 78;
  }

  if (groupVariants.stemmed.includes(queryVariants.stemmed) && queryVariants.stemmed) {
    return 75;
  }

  if (queryVariants.stemmed.includes(groupVariants.stemmed) && groupVariants.stemmed) {
    return 73;
  }

  const queryTokens = new Set(queryVariants.stemmed.split(" ").filter(Boolean));
  const groupTokens = new Set(groupVariants.stemmed.split(" ").filter(Boolean));
  let overlap = 0;

  for (const token of queryTokens) {
    if (groupTokens.has(token)) {
      overlap += 1;
    }
  }

  if (!overlap) {
    return -1;
  }

  return overlap * 10;
}

export function createNotesStore({ supabaseUrl, serviceRoleKey, tableName, activityTableName = "study_activity" }) {
  if (!supabaseUrl || !serviceRoleKey || !tableName) {
    return createNoopNotesStore();
  }

  const endpoint = new URL(`/rest/v1/${tableName}`, supabaseUrl).toString();
  const activityEndpoint = new URL(`/rest/v1/${activityTableName}`, supabaseUrl).toString();
  const preferenceEndpoint = new URL("/rest/v1/user_preferences", supabaseUrl).toString();
  const headers = buildHeaders(serviceRoleKey);

  return {
    enabled: true,
    async saveResearchNote({
      telegramChatId,
      telegramUserId,
      topic,
      originalRequestText,
      learningContext,
      research,
      artifacts
    }) {
      const payload = {
        telegram_chat_id: String(telegramChatId),
        telegram_user_id: telegramUserId ? String(telegramUserId) : null,
        topic: research.topic || topic,
        original_request_text: originalRequestText || topic,
        requested_style: learningContext?.requestedStyle || "standard",
        available_minutes: learningContext?.availableMinutes ?? null,
        overview: research.overview || "",
        notes: research.notes || [],
        diagrams: research.visuals || research.diagrams || [],
        sources: research.sources || [],
        next_topics: research.nextTopics || [],
        study_summary: artifacts?.studySummary || "",
        note_outline: artifacts?.noteOutline || [],
        deeper_aspect_seeds: artifacts?.deeperAspectSeeds || [],
        post_quiz_tinyfish_payload: artifacts?.postQuizTinyfishPayload || {},
        raw_payload: research
      };

      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });

      const body = await parseResponseBody(response);

      if (!response.ok) {
        throw new Error(
          typeof body === "string"
            ? `Supabase insert failed with status ${response.status}: ${body}`
            : `Supabase insert failed with status ${response.status}: ${JSON.stringify(body)}`
        );
      }

      return Array.isArray(body) ? body[0] || null : body;
    },
    async listResearchNotes({
      telegramChatId,
      telegramUserId,
      limit = 20
    }) {
      const url = new URL(endpoint);
      url.searchParams.set("select", "id,created_at,topic,requested_style,available_minutes,overview,study_summary,note_outline,next_topics");
      url.searchParams.set("telegram_chat_id", `eq.${String(telegramChatId)}`);
      if (telegramUserId) {
        url.searchParams.set("telegram_user_id", `eq.${String(telegramUserId)}`);
      }
      url.searchParams.set("order", "created_at.desc");
      url.searchParams.set("limit", String(limit));

      const response = await fetch(url, {
        method: "GET",
        headers
      });

      const body = await parseResponseBody(response);

      if (!response.ok) {
        throw new Error(
          typeof body === "string"
            ? `Supabase list failed with status ${response.status}: ${body}`
            : `Supabase list failed with status ${response.status}: ${JSON.stringify(body)}`
        );
      }

      return Array.isArray(body) ? body : [];
    },
    async listTopicGroups({
      telegramChatId,
      telegramUserId,
      limit = 100
    }) {
      const rows = await this.listResearchNotes({
        telegramChatId,
        telegramUserId,
        limit
      });

      return deriveTopicGroups(rows);
    },
    async findBestTopicGroup({
      telegramChatId,
      telegramUserId,
      query
    }) {
      const groups = await this.listTopicGroups({
        telegramChatId,
        telegramUserId,
        limit: 100
      });

      let bestGroup = null;
      let bestScore = -1;

      for (const group of groups) {
        const score = scoreTopicMatch(query, group);
        if (score > bestScore) {
          bestScore = score;
          bestGroup = group;
        }
      }

      return bestScore >= 10 ? bestGroup : null;
    },
    async getUserPreference({
      telegramChatId,
      telegramUserId
    }) {
      const url = new URL(preferenceEndpoint);
      url.searchParams.set("select", "assistant_style,updated_at");
      url.searchParams.set("telegram_chat_id", `eq.${String(telegramChatId)}`);
      if (telegramUserId) {
        url.searchParams.set("telegram_user_id", `eq.${String(telegramUserId)}`);
      }
      url.searchParams.set("order", "updated_at.desc");
      url.searchParams.set("limit", "1");

      try {
        const response = await fetch(url, {
          method: "GET",
          headers
        });
        const body = await parseResponseBody(response);

        if (!response.ok) {
          throw new Error(
            typeof body === "string"
              ? `Supabase preference lookup failed with status ${response.status}: ${body}`
              : `Supabase preference lookup failed with status ${response.status}: ${JSON.stringify(body)}`
          );
        }

        return Array.isArray(body) ? body[0] || null : null;
      } catch (error) {
        if (isMissingTableError(error)) {
          return null;
        }
        throw error;
      }
    },
    async saveUserPreference({
      telegramChatId,
      telegramUserId,
      assistantStyle
    }) {
      const url = new URL(preferenceEndpoint);
      url.searchParams.set("on_conflict", "telegram_chat_id,telegram_user_id");

      const payload = {
        telegram_chat_id: String(telegramChatId),
        telegram_user_id: telegramUserId ? String(telegramUserId) : null,
        assistant_style: assistantStyle
      };

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            ...headers,
            "Prefer": "resolution=merge-duplicates,return=representation"
          },
          body: JSON.stringify(payload)
        });
        const body = await parseResponseBody(response);

        if (!response.ok) {
          throw new Error(
            typeof body === "string"
              ? `Supabase preference save failed with status ${response.status}: ${body}`
              : `Supabase preference save failed with status ${response.status}: ${JSON.stringify(body)}`
          );
        }

        return Array.isArray(body) ? body[0] || null : body;
      } catch (error) {
        if (isMissingTableError(error)) {
          return null;
        }
        throw error;
      }
    },
    async recordActivity({
      telegramChatId,
      telegramUserId,
      activityType,
      topic = "",
      metadata = {},
      occurredAt = null
    }) {
      const payload = {
        telegram_chat_id: String(telegramChatId),
        telegram_user_id: telegramUserId ? String(telegramUserId) : null,
        activity_type: activityType,
        topic,
        metadata,
        occurred_at: occurredAt
      };

      const response = await fetch(activityEndpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });

      const body = await parseResponseBody(response);

      if (!response.ok) {
        throw new Error(
          typeof body === "string"
            ? `Supabase activity insert failed with status ${response.status}: ${body}`
            : `Supabase activity insert failed with status ${response.status}: ${JSON.stringify(body)}`
        );
      }

      return Array.isArray(body) ? body[0] || null : body;
    },
    async getStreakSummary({
      telegramChatId,
      telegramUserId
    }) {
      const learnUrl = new URL(endpoint);
      learnUrl.searchParams.set("select", "created_at");
      learnUrl.searchParams.set("telegram_chat_id", `eq.${String(telegramChatId)}`);
      if (telegramUserId) {
        learnUrl.searchParams.set("telegram_user_id", `eq.${String(telegramUserId)}`);
      }
      learnUrl.searchParams.set("order", "created_at.desc");
      learnUrl.searchParams.set("limit", "365");

      const learnResponse = await fetch(learnUrl, {
        method: "GET",
        headers
      });
      const learnBody = await parseResponseBody(learnResponse);

      if (!learnResponse.ok) {
        throw new Error(
          typeof learnBody === "string"
            ? `Supabase streak lookup failed with status ${learnResponse.status}: ${learnBody}`
            : `Supabase streak lookup failed with status ${learnResponse.status}: ${JSON.stringify(learnBody)}`
        );
      }

      const activityUrl = new URL(activityEndpoint);
      activityUrl.searchParams.set("select", "created_at,occurred_at,activity_type");
      activityUrl.searchParams.set("telegram_chat_id", `eq.${String(telegramChatId)}`);
      if (telegramUserId) {
        activityUrl.searchParams.set("telegram_user_id", `eq.${String(telegramUserId)}`);
      }
      activityUrl.searchParams.set("order", "created_at.desc");
      activityUrl.searchParams.set("limit", "365");

      let activityRows = [];
      try {
        const activityResponse = await fetch(activityUrl, {
          method: "GET",
          headers
        });
        const activityBody = await parseResponseBody(activityResponse);

        if (!activityResponse.ok) {
          throw new Error(
            typeof activityBody === "string"
              ? `Supabase activity lookup failed with status ${activityResponse.status}: ${activityBody}`
              : `Supabase activity lookup failed with status ${activityResponse.status}: ${JSON.stringify(activityBody)}`
          );
        }

        activityRows = Array.isArray(activityBody) ? activityBody : [];
      } catch (error) {
        if (!isMissingTableError(error)) {
          throw error;
        }
      }

      return buildStreakSummary(
        Array.isArray(learnBody) ? learnBody : [],
        activityRows
      );
    }
  };
}
