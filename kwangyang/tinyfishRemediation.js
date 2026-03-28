import { TinyFish, RunStatus } from "@tiny-fish/sdk";
import { createClient } from "@supabase/supabase-js";

import { inferDomain } from "./domainProfiles.js";
import { normalizeNotes, safeJsonParse } from "./utils.js";

function normalizeUrlTarget(entry) {
  if (!entry) {
    return null;
  }

  if (typeof entry === "string") {
    return { url: entry };
  }

  if (typeof entry === "object") {
    return {
      url: entry.url || entry.source_url || entry.start_url || entry.link || null,
      label: entry.label || entry.name || null,
      goal: entry.goal || entry.goal_template || null,
      category: entry.category || null,
    };
  }

  return null;
}

function extractPayloadTargets(payload) {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const buckets = [
    payload.targets,
    payload.sources,
    payload.urls,
    payload.source_urls,
    payload.remediation_targets,
  ];

  const targets = [];
  for (const bucket of buckets) {
    if (!Array.isArray(bucket)) {
      continue;
    }
    for (const entry of bucket) {
      const normalized = normalizeUrlTarget(entry);
      if (normalized?.url) {
        targets.push(normalized);
      }
    }
  }

  if (payload.start_url) {
    targets.push({ url: payload.start_url, label: payload.label || null, goal: payload.goal || null });
  }

  const deduped = [];
  const seen = new Set();
  for (const target of targets) {
    if (seen.has(target.url)) {
      continue;
    }
    seen.add(target.url);
    deduped.push(target);
  }
  return deduped;
}

function buildFallbackTargets(topic, explicitDomain) {
  const domain = inferDomain(topic, explicitDomain);
  return domain.sources.map((source) => ({
    url: source.startUrlTemplate.replace("{topic_query}", encodeURIComponent(topic)),
    label: source.label,
    goal: source.goalTemplate.replaceAll("{topic}", topic),
    category: source.category,
  }));
}

function stringifyJsonSnippet(value, fallback = "") {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (typeof value === "string") {
    return value.trim() || fallback;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return fallback;
  }
}

function pickTarget(targets, preferredCategory, index) {
  const categoryMatch = targets.find((target) => target.category === preferredCategory);
  if (categoryMatch) {
    return categoryMatch;
  }
  return targets[index % targets.length];
}

export class TinyFishRemediationProvider {
  constructor({
    apiKey = process.env.TINYFISH_API_KEY,
    timeoutMs = Number(process.env.AILEARN_TINYFISH_TIMEOUT || 90) * 1000,
    progressHook = null,
    supabaseUrl = process.env.SUPABASE_URL,
    supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY,
    studyNotesTable = process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes",
    telegramChatId = process.env.AILEARN_TELEGRAM_CHAT_ID || null,
  } = {}) {
    this.client = new TinyFish({ apiKey, timeout: timeoutMs });
    this.progressHook = progressHook;
    this.studyNotesTable = studyNotesTable;
    this.telegramChatId = telegramChatId;
    this.supabase = supabaseUrl && supabaseKey
      ? createClient(supabaseUrl, supabaseKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;
  }

  async buildContext(state, question, evaluation) {
    const noteRow = await this.#loadLatestStudyNote(state.topic);
    const payloadTargets = extractPayloadTargets(noteRow?.post_quiz_tinyfish_payload);
    const fallbackTargets = buildFallbackTargets(state.topic, state.domain?.key);
    const targets = payloadTargets.length > 0 ? payloadTargets : fallbackTargets;
    const missingPoints = (evaluation.missing_points || []).join(", ") || question.why_this_now;
    const misconceptionTags = (evaluation.misconception_tags || []).join(", ") || "None";
    const noteSummary = noteRow
      ? `${noteRow.overview}\n${noteRow.study_summary}\n${stringifyJsonSnippet(noteRow.deeper_aspect_seeds)}`
      : "";

    const lanes = [
      {
        name: "Alternative explanation",
        category: "docs",
        prompt: `Find a differently worded explanation for the concept behind "${question.stem}". Focus on these missing points: ${missingPoints}. Use the learner's current note context when relevant: ${noteSummary}. Return JSON only with keys title, source_url, lesson.`,
      },
      {
        name: "Worked example",
        category: "papers",
        prompt: `Find a concrete worked example for "${question.stem}". Emphasize these missing points: ${missingPoints}. Use the learner's current note context when relevant: ${noteSummary}. Return JSON only with keys title, source_url, lesson.`,
      },
      {
        name: "Confusion pair",
        category: "community",
        prompt: `Find the most common confusion pair or nearby concept people mix up with "${question.stem}". Current misconception tags: ${misconceptionTags}. Return JSON only with keys title, source_url, lesson.`,
      },
      {
        name: "Mnemonic",
        category: "news",
        prompt: `Find a memorable analogy, anchor, or mnemonic for the idea behind "${question.stem}". Focus on these missing points: ${missingPoints}. Return JSON only with keys title, source_url, lesson.`,
      },
    ];

    this.#notify("Fetching TinyFish remediation notes...");
    const results = await Promise.allSettled(
      lanes.map((lane, index) => {
        const target = pickTarget(targets, lane.category, index);
        return this.#runTarget(lane, target);
      }),
    );

    const contextParts = [];
    for (let index = 0; index < lanes.length; index += 1) {
      const lane = lanes[index];
      const result = results[index];
      if (result.status !== "fulfilled") {
        continue;
      }

      const lessonValue = result.value.lesson || normalizeNotes(result.value.notes).join(" ");
      const lesson = String(lessonValue || "").trim();
      if (!lesson) {
        continue;
      }

      contextParts.push(
        `[${lane.name}]\nTitle: ${String(result.value.title || "Untitled source").trim()}\nLesson: ${lesson}\nSource: ${String(result.value.source_url || "No URL returned").trim()}`,
      );
    }

    return contextParts.join("\n\n") || "No TinyFish remediation context was available.";
  }

  async #runTarget(lane, target) {
    this.#notify(`Starting TinyFish: ${lane.name}`);
    const response = await this.client.agent.run({
      url: target.url,
      goal: target.goal ? `${lane.prompt}\n\nAdditional site guidance: ${target.goal}` : lane.prompt,
    });

    if (response.status !== RunStatus.COMPLETED) {
      const message = response.error?.message ?? "TinyFish run failed";
      throw new Error(`${lane.name}: ${message}`);
    }

    const payload = typeof response.result === "object" && response.result !== null
      ? response.result
      : safeJsonParse(String(response.result || ""));

    this.#notify(`Finished TinyFish: ${lane.name}`);
    return payload;
  }

  async #loadLatestStudyNote(topic) {
    if (!this.supabase) {
      return null;
    }

    let query = this.supabase
      .from(this.studyNotesTable)
      .select("id, overview, study_summary, deeper_aspect_seeds, post_quiz_tinyfish_payload, topic, created_at")
      .order("created_at", { ascending: false })
      .limit(1);

    if (this.telegramChatId) {
      query = query.eq("telegram_chat_id", this.telegramChatId);
    }

    if (topic) {
      query = query.ilike("topic", `%${topic}%`);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Supabase read failed for ${this.studyNotesTable}: ${error.message}`);
    }

    return data?.[0] || null;
  }

  #notify(message) {
    if (this.progressHook) {
      this.progressHook(message);
    }
  }
}
