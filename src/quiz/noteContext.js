import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

import { dedupePreserveOrder } from "./utils.js";

function scoreSection(section, keywords) {
  const lowered = section.toLowerCase();
  let score = 0;
  for (const keyword of keywords) {
    if (!keyword) {
      continue;
    }
    if (lowered.includes(keyword)) {
      score += 1;
    }
  }
  return score;
}

function splitIntoSections(rawText) {
  return rawText
    .split(/\n\s*\n/g)
    .map((section) => section.trim())
    .filter(Boolean);
}

function buildKeywords(topic, turnHistory) {
  const baseKeywords = String(topic)
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter((token) => token.length >= 3);

  const weaknessKeywords = turnHistory
    .slice(-10)
    .flatMap((record) => record.misconception_tags || [])
    .map((tag) => String(tag).toLowerCase());

  return dedupePreserveOrder([...baseKeywords, ...weaknessKeywords]);
}

function flattenJson(value, collector) {
  if (value === null || value === undefined) {
    return;
  }
  if (typeof value === "string") {
    const normalized = value.trim();
    if (normalized) {
      collector.push(normalized);
    }
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    collector.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      flattenJson(item, collector);
    }
    return;
  }
  if (typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
        const normalized = String(item).trim();
        if (normalized) {
          collector.push(`${key}: ${normalized}`);
        }
      } else {
        flattenJson(item, collector);
      }
    }
  }
}

function buildSectionsFromStudyNote(row) {
  const sections = [];
  const sources = Array.isArray(row.sources) ? row.sources : [];
  const sourceUrls = sources
    .map((item) => {
      if (typeof item === "string") {
        return item;
      }
      if (item && typeof item === "object") {
        return item.url || item.source_url || item.link || null;
      }
      return null;
    })
    .filter(Boolean);

  const addSection = (title, text) => {
    const normalized = String(text ?? "").trim();
    if (!normalized) {
      return;
    }
    sections.push({
      title,
      text: normalized,
      source_url: sourceUrls[0] || `supabase://study_notes/${row.id}`,
      published_at: row.created_at,
      why_it_matters: `Pulled from stored study notes for ${row.topic}.`,
    });
  };

  addSection(`${row.topic} overview`, row.overview);
  addSection(`${row.topic} summary`, row.study_summary);

  const notesText = [];
  flattenJson(row.notes, notesText);
  if (notesText.length > 0) {
    addSection(`${row.topic} detailed notes`, notesText.join("\n"));
  }

  const outlineText = [];
  flattenJson(row.note_outline, outlineText);
  if (outlineText.length > 0) {
    addSection(`${row.topic} outline`, outlineText.join("\n"));
  }

  const deeperSeeds = [];
  flattenJson(row.deeper_aspect_seeds, deeperSeeds);
  if (deeperSeeds.length > 0) {
    addSection(`${row.topic} deeper aspects`, deeperSeeds.join("\n"));
  }

  const nextTopics = [];
  flattenJson(row.next_topics, nextTopics);
  if (nextTopics.length > 0) {
    addSection(`${row.topic} next topics`, nextTopics.join("\n"));
  }

  return sections;
}

export class NotesContextProvider {
  constructor({
    notesFilePath,
    progressHook = null,
    maxSections = 5,
    supabaseUrl = process.env.SUPABASE_URL,
    supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY,
    studyNotesTable = process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes",
    telegramChatId = process.env.AILEARN_TELEGRAM_CHAT_ID || null,
  } = {}) {
    this.notesFilePath = notesFilePath ? resolve(notesFilePath) : null;
    this.progressHook = progressHook;
    this.maxSections = maxSections;
    this.studyNotesTable = studyNotesTable;
    this.telegramChatId = telegramChatId;
    this.supabase = supabaseUrl && supabaseKey
      ? createClient(supabaseUrl, supabaseKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;
  }

  async buildQuestionContext(state) {
    if (this.supabase) {
      return this.#buildContextFromSupabase(state);
    }
    if (this.notesFilePath) {
      return this.#buildContextFromFile(state);
    }

    throw new Error(
      "Question generation needs either Supabase study_notes access, or a --notes-file fallback.",
    );
  }

  async #buildContextFromSupabase(state) {
    const scope = this.telegramChatId
      ? `chat ${this.telegramChatId}`
      : "all matching study notes";
    this.#notify(`Loading study notes from Supabase table ${this.studyNotesTable} for ${scope}`);
    const data = await this.#loadStudyNotes(state.topic);
    if (!data || data.length === 0) {
      const selector = this.telegramChatId
        ? `telegram_chat_id=${this.telegramChatId} and topic=${state.topic}`
        : `topic=${state.topic}`;
      throw new Error(`No study_notes rows found for ${selector}.`);
    }

    const sections = data.flatMap((row) => buildSectionsFromStudyNote(row));
    if (sections.length === 0) {
      throw new Error(`study_notes rows were found, but no usable note content was extracted.`);
    }

    return this.#rankSections(state, sections);
  }

  async #loadStudyNotes(topic) {
    const pageSize = 1000;
    let from = 0;
    const rows = [];

    while (true) {
      let query = this.supabase
        .from(this.studyNotesTable)
        .select(
          "id, created_at, telegram_chat_id, topic, overview, notes, sources, next_topics, study_summary, note_outline, deeper_aspect_seeds",
        )
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1);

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

      if (!data || data.length === 0) {
        break;
      }

      rows.push(...data);
      if (data.length < pageSize) {
        break;
      }

      from += pageSize;
    }

    return rows;
  }

  async #buildContextFromFile(state) {
    this.#notify(`Loading note context from ${this.notesFilePath}`);
    const rawText = await readFile(this.notesFilePath, "utf8");
    const sections = splitIntoSections(rawText);
    if (sections.length === 0) {
      throw new Error(`No note content found in ${this.notesFilePath}`);
    }

    return this.#rankSections(
      state,
      sections.map((section, index) => ({
        title: `Note section ${index + 1}`,
        text: section,
        source_url: this.notesFilePath,
        published_at: null,
        why_it_matters: `Relevant note context for ${state.topic}.`,
      })),
    );
  }

  #rankSections(state, sections) {
    const keywords = buildKeywords(state.topic, state.turn_history);
    const rankedSections = sections
      .map((section, index) => ({
        ...section,
        index,
        score: scoreSection(section.text, keywords),
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .slice(0, this.maxSections)
      .sort((a, b) => a.index - b.index);

    return rankedSections.map((entry) => ({
      title: entry.title,
      source_url: entry.source_url,
      published_at: entry.published_at,
      notes: [entry.text],
      hook: entry.text.slice(0, 140),
      why_it_matters: entry.why_it_matters,
      raw_result: { index: entry.index },
    }));
  }

  #notify(message) {
    if (this.progressHook) {
      this.progressHook(message);
    }
  }
}
