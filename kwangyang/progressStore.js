import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

function emptyStore() {
  return { attempts: [] };
}

export class ProgressStore {
  constructor({ storePath = "data/progress.json" } = {}) {
    this.storePath = resolve(storePath);
  }

  async appendAttempt(attempt) {
    const store = await this.#readStore();
    store.attempts.push(attempt);
    await this.#writeStore(store);
  }

  async saveReport() {}

  async getAttempts({ learnerId, topic }) {
    const store = await this.#readStore();
    return store.attempts.filter((attempt) => {
      if (learnerId && attempt.learner_id !== learnerId) {
        return false;
      }
      if (topic && attempt.topic !== topic) {
        return false;
      }
      return true;
    });
  }

  async buildReport({ learnerId, topic }) {
    const attempts = await this.getAttempts({ learnerId, topic });
    return ProgressStore.buildReportFromAttempts({ learnerId, topic, attempts });
  }

  static buildReportFromAttempts({ learnerId, topic, attempts }) {
    const recentWindow = attempts.slice(-10);
    const previousWindow = attempts.slice(-20, -10);

    const recentAccuracy = this.#accuracy(recentWindow);
    const previousAccuracy = this.#accuracy(previousWindow);
    const accuracyDelta =
      previousAccuracy === null || recentAccuracy === null
        ? null
        : Number((recentAccuracy - previousAccuracy).toFixed(2));

    const recentMisconceptions = this.#countTags(recentWindow);
    const previousMisconceptions = this.#countTags(previousWindow);

    const improvingTags = Object.entries(previousMisconceptions)
      .filter(([tag, count]) => count > (recentMisconceptions[tag] || 0))
      .map(([tag]) => tag);

    const worseningTags = Object.entries(recentMisconceptions)
      .filter(([tag, count]) => count > (previousMisconceptions[tag] || 0))
      .map(([tag]) => tag);

    return {
      learner_id: learnerId,
      topic,
      attempts_total: attempts.length,
      recent_accuracy: recentAccuracy,
      previous_accuracy: previousAccuracy,
      accuracy_delta: accuracyDelta,
      strongest_recent_tags: this.#topEntries(recentMisconceptions),
      improving_tags: improvingTags,
      worsening_tags: worseningTags,
      recent_attempts: recentWindow.map((attempt) => ({
        timestamp: attempt.timestamp,
        verdict: attempt.verdict,
        score: attempt.score,
        misconception_tags: attempt.misconception_tags,
      })),
    };
  }

  static #accuracy(attempts) {
    if (attempts.length === 0) {
      return null;
    }
    const total = attempts.reduce((sum, attempt) => sum + Number(attempt.score || 0), 0);
    return Number((total / attempts.length).toFixed(2));
  }

  static #countTags(attempts) {
    const counts = {};
    for (const attempt of attempts) {
      for (const tag of attempt.misconception_tags || []) {
        counts[tag] = (counts[tag] || 0) + 1;
      }
    }
    return counts;
  }

  static #topEntries(counts) {
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 5)
      .map(([tag, count]) => ({ tag, count }));
  }

  async #readStore() {
    try {
      const raw = await readFile(this.storePath, "utf8");
      return JSON.parse(raw);
    } catch (error) {
      if (error && typeof error === "object" && error.code === "ENOENT") {
        return emptyStore();
      }
      throw error;
    }
  }

  async #writeStore(store) {
    await mkdir(dirname(this.storePath), { recursive: true });
    await writeFile(this.storePath, JSON.stringify(store, null, 2), "utf8");
  }
}
