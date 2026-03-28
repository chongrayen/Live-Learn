import { dedupePreserveOrder, safeJsonParse } from "./utils.js";

export class LiveLearnEngine {
  constructor({ openaiClient, generationModel, retrieval, remediation }) {
    this.client = openaiClient;
    this.generationModel = generationModel;
    this.retrieval = retrieval;
    this.remediation = remediation;
  }

  async buildQuestionContext(state) {
    return this.retrieval.buildQuestionContext(state);
  }

  async generateQuestionSet(state, context, count) {
    const requestedCount = Math.max(1, Number(count || 1));
    if (requestedCount === 1) {
      return [await this.generateQuestion(state, context)];
    }

    const contextBlob = this.#formatContextBlob(context);
    const priorQuestions = state.asked_questions.slice(-5).map((question) => `- ${question}`).join("\n") || "- None yet";
    const misconceptionHistory =
      state.turn_history
        .slice(-5)
        .flatMap((record) => record.misconception_tags)
        .map((tag) => `- ${tag}`)
        .join("\n") || "- None yet";

    const response = await this.client.responses.create({
      model: this.generationModel,
      input: [
        {
          role: "system",
          content:
            "You are Live&Learn, a tutoring system that turns stored study notes into a batch of distinct free-response quiz questions. Return JSON only.",
        },
        {
          role: "user",
          content: `
Learner topic: ${state.topic}
Domain profile: ${state.domain.label}
Question count: ${requestedCount}

Avoid repeating these prior questions:
${priorQuestions}

Misconceptions to probe or avoid:
${misconceptionHistory}

Study notes:
${contextBlob}

Return JSON only with this shape:
{
  "questions": [
    {
      "stem": "...",
      "why_this_now": "...",
      "difficulty": "...",
      "ideal_answer": "...",
      "grading_notes": ["..."],
      "source_urls": ["..."]
    }
  ]
}

Requirements:
- Generate exactly ${requestedCount} distinct questions.
- Keep the set non-overlapping.
- Start with more foundational questions and move toward more applied or synthesis-heavy questions later in the set.
          `.trim(),
        },
      ],
    });

    const payload = safeJsonParse(response.output_text);
    const rawQuestions = Array.isArray(payload) ? payload : payload.questions;
    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
      throw new Error("Question batch generation returned no questions.");
    }

    return rawQuestions.slice(0, requestedCount).map((question) => this.#normalizeQuestion(question, context));
  }

  async generateQuestion(state, context) {
    const difficulty = this.#difficultyTarget(state);
    const contextBlob = this.#formatContextBlob(context);
    const priorQuestions = state.asked_questions.slice(-5).map((question) => `- ${question}`).join("\n") || "- None yet";
    const misconceptionHistory =
      state.turn_history
        .slice(-5)
        .flatMap((record) => record.misconception_tags)
        .map((tag) => `- ${tag}`)
        .join("\n") || "- None yet";

    const response = await this.client.responses.create({
      model: this.generationModel,
      input: [
        {
          role: "system",
          content:
            "You are Live&Learn, a tutoring system that turns fresh source notes into one high-signal free-response quiz question. Return JSON only.",
        },
        {
          role: "user",
          content: `
Learner topic: ${state.topic}
Domain profile: ${state.domain.label}
Target difficulty: ${difficulty}

Avoid repeating these prior questions:
${priorQuestions}

Misconceptions to probe or avoid:
${misconceptionHistory}

Fresh source notes:
${contextBlob}

Return JSON only with keys:
- stem
- why_this_now
- difficulty
- ideal_answer
- grading_notes (array of strings)
- source_urls (array of strings)
          `.trim(),
        },
      ],
    });

    return this.#normalizeQuestion(safeJsonParse(response.output_text), context);
  }

  async evaluateAnswer(question, userAnswer) {
    const response = await this.client.responses.create({
      model: this.generationModel,
      input: [
        {
          role: "system",
          content:
            "You are an exact but fair tutor. Grade the learner for semantic correctness, not wording. Return JSON only.",
        },
        {
          role: "user",
          content: `
Question: ${question.stem}
Why this matters now: ${question.why_this_now}
Ideal answer: ${question.ideal_answer}
Grading notes: ${(question.grading_notes || []).join("; ") || "No additional notes."}

Learner answer:
${userAnswer}

Return JSON only with keys:
- verdict ("correct", "partial", or "incorrect")
- score (number between 0 and 1)
- feedback
- missing_points (array of strings)
- misconception_tags (array of strings)
- next_step
          `.trim(),
        },
      ],
    });

    const evaluation = safeJsonParse(response.output_text);
    evaluation.missing_points = Array.isArray(evaluation.missing_points) ? evaluation.missing_points : [];
    evaluation.misconception_tags = Array.isArray(evaluation.misconception_tags) ? evaluation.misconception_tags : [];
    evaluation.score = Number(evaluation.score ?? 0);
    return evaluation;
  }

  async buildRemediationContext(state, question, evaluation) {
    return this.remediation.buildContext(state, question, evaluation);
  }

  async buildMicroLesson(state, question, evaluation) {
    const lessonContext = await this.buildRemediationContext(state, question, evaluation);
    const response = await this.client.responses.create({
      model: this.generationModel,
      input: [
        {
          role: "system",
          content:
            "You create short, high-signal remediation lessons immediately after a learner misses a question. Return JSON only.",
        },
        {
          role: "user",
          content: `
Learner topic: ${state.topic}
Question: ${question.stem}
Ideal answer: ${question.ideal_answer}
Tutor verdict: ${evaluation.verdict}
Missing points: ${(evaluation.missing_points || []).join(", ") || "None provided"}
Misconception tags: ${(evaluation.misconception_tags || []).join(", ") || "None provided"}

Remediation source notes:
${lessonContext}

Return JSON only with keys:
- alternative_explanation
- worked_example
- common_confusion
- mnemonic
- encouragement
          `.trim(),
        },
      ],
    });

    return safeJsonParse(response.output_text);
  }

  async buildConsolidatedMicroLesson(state, remediationEntries) {
    if (!Array.isArray(remediationEntries) || remediationEntries.length === 0) {
      throw new Error("Consolidated micro-lesson requires at least one remediation entry.");
    }

    const remediationBlob = remediationEntries
      .map((entry, index) => {
        const missingPoints = (entry.evaluation?.missing_points || []).join(", ") || "None provided";
        const misconceptionTags = (entry.evaluation?.misconception_tags || []).join(", ") || "None provided";
        return `
[Miss ${index + 1}]
Question: ${entry.question.stem}
Verdict: ${entry.evaluation.verdict}
Missing points: ${missingPoints}
Misconception tags: ${misconceptionTags}
Context:
${entry.context}
        `.trim();
      })
      .join("\n\n");

    const response = await this.client.responses.create({
      model: this.generationModel,
      input: [
        {
          role: "system",
          content:
            "You create one consolidated remediation lesson for a quiz session with multiple misses. Return JSON only.",
        },
        {
          role: "user",
          content: `
Learner topic: ${state.topic}
Domain profile: ${state.domain.label}

Missed-question remediation packets:
${remediationBlob}

Return JSON only with keys:
- headline
- pattern_summary
- key_takeaways (array of strings)
- alternative_explanation
- worked_example
- common_confusion
- mnemonic
- next_steps (array of strings)
          `.trim(),
        },
      ],
    });

    const lesson = safeJsonParse(response.output_text);
    lesson.key_takeaways = Array.isArray(lesson.key_takeaways) ? lesson.key_takeaways : [];
    lesson.next_steps = Array.isArray(lesson.next_steps) ? lesson.next_steps : [];
    return lesson;
  }

  #difficultyTarget(state) {
    if (state.turn_history.length === 0) {
      return "medium";
    }
    if (state.correct_streak >= 2) {
      return "hard";
    }
    if (state.turn_history.at(-1)?.verdict === "incorrect") {
      return "easy";
    }
    return "medium";
  }

  #normalizeQuestion(question, context) {
    const normalized = { ...question };
    if (!Array.isArray(normalized.source_urls) || normalized.source_urls.length === 0) {
      normalized.source_urls = dedupePreserveOrder(context.map((item) => item.source_url).filter(Boolean)).slice(0, 5);
    }
    if (!Array.isArray(normalized.grading_notes)) {
      normalized.grading_notes = [];
    }
    return normalized;
  }

  #formatContextBlob(context) {
    return context
      .map((item) => {
        const noteLines = (item.notes || []).map((note) => `- ${note}`).join("\n") || "- No notes returned";
        return `
[${item.title}]
Title: ${item.title}
Published: ${item.published_at || "Unknown"}
Source URL: ${item.source_url}
Why it matters: ${item.why_it_matters}
Notes:
${noteLines}
Hook: ${item.hook}
        `.trim();
      })
      .join("\n\n");
  }
}
