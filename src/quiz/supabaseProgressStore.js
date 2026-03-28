import { createClient } from "@supabase/supabase-js";

import { ProgressStore } from "./progressStore.js";

function tableNamesFromEnv() {
  return {
    attempts: process.env.SUPABASE_QUIZ_ATTEMPTS_TABLE || "quiz_attempts",
    reports: process.env.SUPABASE_PROGRESS_REPORTS_TABLE || "progress_reports",
  };
}

function reportToRow(report) {
  return {
    learner_id: report.learner_id,
    topic: report.topic,
    attempts_count: report.attempts_total,
    recent_accuracy: report.recent_accuracy,
    previous_accuracy: report.previous_accuracy,
    accuracy_delta: report.accuracy_delta,
    improving_tags: report.improving_tags || [],
    worsening_tags: report.worsening_tags || [],
    strongest_recent_tags: report.strongest_recent_tags || [],
    report_body: report,
  };
}

export class SupabaseProgressStore {
  constructor({
    url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY,
    tables = tableNamesFromEnv(),
  } = {}) {
    if (!url || !key) {
      throw new Error("Supabase progress store requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY.");
    }

    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.tables = tables;
  }

  async appendAttempt(attempt) {
    const row = {
      learner_id: attempt.learner_id,
      topic: attempt.topic,
      question_text: attempt.question,
      question_source: attempt.question_source || "openai_notes",
      notes_source_ref: attempt.notes_source_ref || null,
      answer_text: attempt.answer_text || null,
      verdict: attempt.verdict,
      score: attempt.score,
      misconception_tags: attempt.misconception_tags || [],
      missing_points: attempt.missing_points || [],
      source_urls: attempt.source_urls || [],
      microlesson_used: Boolean(attempt.microlesson_used),
      microlesson_source: attempt.microlesson_source || null,
      metadata: attempt.metadata || {},
      created_at: attempt.timestamp,
    };

    const { error } = await this.client.from(this.tables.attempts).insert(row);
    if (error) {
      throw new Error(`Supabase insert failed for ${this.tables.attempts}: ${error.message}`);
    }
  }

  async getAttempts({ learnerId, topic }) {
    let query = this.client
      .from(this.tables.attempts)
      .select(
        "learner_id, topic, question_text, verdict, score, misconception_tags, missing_points, source_urls, created_at",
      )
      .order("created_at", { ascending: true });

    if (learnerId) {
      query = query.eq("learner_id", learnerId);
    }
    if (topic) {
      query = query.eq("topic", topic);
    }

    const { data, error } = await query;
    if (error) {
      throw new Error(`Supabase read failed for ${this.tables.attempts}: ${error.message}`);
    }

    return (data || []).map((row) => ({
      learner_id: row.learner_id,
      topic: row.topic,
      question: row.question_text,
      verdict: row.verdict,
      score: row.score,
      misconception_tags: row.misconception_tags || [],
      missing_points: row.missing_points || [],
      source_urls: row.source_urls || [],
      timestamp: row.created_at,
    }));
  }

  async buildReport({ learnerId, topic }) {
    const attempts = await this.getAttempts({ learnerId, topic });
    return ProgressStore.buildReportFromAttempts({ learnerId, topic, attempts });
  }

  async saveReport(report) {
    const { error } = await this.client.from(this.tables.reports).insert(reportToRow(report));
    if (error) {
      throw new Error(`Supabase insert failed for ${this.tables.reports}: ${error.message}`);
    }
  }
}

export function createProgressStore({ localStorePath } = {}) {
  const hasSupabase = Boolean(process.env.SUPABASE_URL) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY);

  if (hasSupabase) {
    return new SupabaseProgressStore();
  }

  return new ProgressStore({ storePath: localStorePath });
}
