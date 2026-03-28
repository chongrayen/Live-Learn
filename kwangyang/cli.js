import "dotenv/config";
import process from "node:process";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import OpenAI from "openai";

import { DOMAIN_REGISTRY, genericProfile, inferDomain } from "./domainProfiles.js";
import { LiveLearnEngine } from "./engine.js";
import { NotesContextProvider } from "./noteContext.js";
import { createProgressStore } from "./supabaseProgressStore.js";
import { TinyFishRemediationProvider } from "./tinyfishRemediation.js";
import { EXIT_WORDS, wrapBlock } from "./utils.js";

export function printBanner() {
  console.log("=".repeat(96));
  console.log("Live&Learn CLI");
  console.log("Type your answer in free text. Enter 'quit' at any prompt to stop.");
  console.log("=".repeat(96));
}

export function printStatus(message) {
  console.log(`[status] ${message}`);
}

function printQuestion(question) {
  console.log("");
  console.log("Question");
  console.log(wrapBlock(question.stem, 2));
  console.log("");
  console.log("Why now");
  console.log(wrapBlock(question.why_this_now, 2));

  if (Array.isArray(question.source_urls) && question.source_urls.length > 0) {
    console.log("");
    console.log("Sources");
    for (const source of question.source_urls.slice(0, 5)) {
      console.log(`  - ${source}`);
    }
  }
}

function printFeedback(evaluation) {
  console.log("");
  console.log(`Verdict: ${evaluation.verdict} | Score: ${Number(evaluation.score).toFixed(2)}`);
  console.log(wrapBlock(evaluation.feedback, 2));

  if (Array.isArray(evaluation.missing_points) && evaluation.missing_points.length > 0) {
    console.log("");
    console.log("Missing points");
    for (const point of evaluation.missing_points) {
      console.log(wrapBlock(`- ${point}`, 2));
    }
  }
}

function printMicroLesson(microLesson) {
  console.log("");
  console.log("Micro-lesson");
  console.log(wrapBlock(microLesson.alternative_explanation, 2));
  console.log("");
  console.log("Worked example");
  console.log(wrapBlock(microLesson.worked_example, 2));
  console.log("");
  console.log("Common confusion");
  console.log(wrapBlock(microLesson.common_confusion, 2));
  console.log("");
  console.log("Mnemonic");
  console.log(wrapBlock(microLesson.mnemonic, 2));
  console.log("");
  console.log(wrapBlock(microLesson.encouragement, 2));
}

function printConsolidatedMicroLesson(microLesson) {
  console.log("");
  console.log("Post-quiz micro-lesson");
  if (microLesson.headline) {
    console.log(wrapBlock(microLesson.headline, 2));
  }
  if (microLesson.pattern_summary) {
    console.log("");
    console.log("Pattern summary");
    console.log(wrapBlock(microLesson.pattern_summary, 2));
  }
  if (Array.isArray(microLesson.key_takeaways) && microLesson.key_takeaways.length > 0) {
    console.log("");
    console.log("Key takeaways");
    for (const takeaway of microLesson.key_takeaways) {
      console.log(wrapBlock(`- ${takeaway}`, 2));
    }
  }
  if (microLesson.alternative_explanation) {
    console.log("");
    console.log("Alternative explanation");
    console.log(wrapBlock(microLesson.alternative_explanation, 2));
  }
  if (microLesson.worked_example) {
    console.log("");
    console.log("Worked example");
    console.log(wrapBlock(microLesson.worked_example, 2));
  }
  if (microLesson.common_confusion) {
    console.log("");
    console.log("Common confusion");
    console.log(wrapBlock(microLesson.common_confusion, 2));
  }
  if (microLesson.mnemonic) {
    console.log("");
    console.log("Mnemonic");
    console.log(wrapBlock(microLesson.mnemonic, 2));
  }
  if (Array.isArray(microLesson.next_steps) && microLesson.next_steps.length > 0) {
    console.log("");
    console.log("Next steps");
    for (const step of microLesson.next_steps) {
      console.log(wrapBlock(`- ${step}`, 2));
    }
  }
}

function printProgressReport(report) {
  console.log("");
  console.log("Progress report");
  console.log(wrapBlock(`Attempts tracked: ${report.attempts_total}`, 2));

  if (report.recent_accuracy !== null) {
    console.log(wrapBlock(`Recent accuracy: ${report.recent_accuracy}`, 2));
  }
  if (report.previous_accuracy !== null) {
    console.log(wrapBlock(`Previous accuracy: ${report.previous_accuracy}`, 2));
  }
  if (report.accuracy_delta !== null) {
    console.log(wrapBlock(`Accuracy delta: ${report.accuracy_delta > 0 ? "+" : ""}${report.accuracy_delta}`, 2));
  }
  if (report.improving_tags.length > 0) {
    console.log(wrapBlock(`Improving areas: ${report.improving_tags.join(", ")}`, 2));
  }
  if (report.worsening_tags.length > 0) {
    console.log(wrapBlock(`Needs attention: ${report.worsening_tags.join(", ")}`, 2));
  }
}

function parseArgs(argv) {
  const args = {
    topic: null,
    domain: null,
    learnerId: process.env.AILEARN_LEARNER_ID || "default",
    telegramChatId: process.env.AILEARN_TELEGRAM_CHAT_ID || null,
    notesFile: process.env.AILEARN_NOTES_FILE || null,
    studyNotesTable: process.env.SUPABASE_STUDY_NOTES_TABLE || "study_notes",
    progressStore: process.env.AILEARN_PROGRESS_STORE || "data/progress.json",
    reportOnly: false,
    questions: 3,
    generationModel: process.env.AILEARN_GENERATION_MODEL || "gpt-4.1",
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--topic") {
      args.topic = argv[index + 1] ?? null;
      index += 1;
    } else if (token === "--domain") {
      args.domain = argv[index + 1] ?? null;
      index += 1;
    } else if (token === "--learner-id") {
      args.learnerId = argv[index + 1] ?? args.learnerId;
      index += 1;
    } else if (token === "--telegram-chat-id") {
      args.telegramChatId = argv[index + 1] ?? args.telegramChatId;
      index += 1;
    } else if (token === "--notes-file") {
      args.notesFile = argv[index + 1] ?? args.notesFile;
      index += 1;
    } else if (token === "--study-notes-table") {
      args.studyNotesTable = argv[index + 1] ?? args.studyNotesTable;
      index += 1;
    } else if (token === "--progress-store") {
      args.progressStore = argv[index + 1] ?? args.progressStore;
      index += 1;
    } else if (token === "--questions") {
      args.questions = Number(argv[index + 1] ?? args.questions);
      index += 1;
    } else if (token === "--generation-model") {
      args.generationModel = argv[index + 1] ?? args.generationModel;
      index += 1;
    } else if (token === "--report-only") {
      args.reportOnly = true;
    } else if (token === "-h" || token === "--help") {
      printHelp();
      process.exit(0);
    }
  }

  return args;
}

function printHelp() {
  console.log(`usage: npm run ailearn -- [--topic TOPIC] [--telegram-chat-id ID] [--study-notes-table TABLE] [--notes-file PATH] [--learner-id ID] [--progress-store PATH] [--domain ${Object.keys(DOMAIN_REGISTRY).concat("generic").join("|")}] [--questions QUESTIONS] [--generation-model MODEL] [--report-only]`);
}

async function promptForTopic(rl, initialTopic) {
  if (initialTopic) {
    return initialTopic.trim();
  }

  const topic = (await rl.question("Topic: ")).trim();
  if (EXIT_WORDS.has(topic.toLowerCase())) {
    throw new Error("__STOP__");
  }
  if (!topic) {
    throw new Error("A topic is required to start the quiz loop.");
  }
  return topic;
}

export async function runQuizLoop(rawArgs = process.argv.slice(2)) {
  const args = parseArgs(rawArgs);

  if (!args.reportOnly && !process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is required in the environment or .env file.");
  }
  if (!args.reportOnly && !process.env.TINYFISH_API_KEY) {
    throw new Error("TINYFISH_API_KEY is required in the environment or .env file.");
  }
  const rl = readline.createInterface({ input, output });
  const progressStore = createProgressStore({ localStorePath: args.progressStore });

  try {
    const topic = args.reportOnly ? (args.topic || "all-topics") : await promptForTopic(rl, args.topic);
    const domain = args.domain === "generic" ? genericProfile() : inferDomain(topic, args.domain);
    const state = {
      topic,
      domain,
      learner_id: args.learnerId,
      asked_questions: [],
      turn_history: [],
      correct_streak: 0,
    };

    if (args.reportOnly) {
      const report = await progressStore.buildReport({
        learnerId: args.learnerId,
        topic: args.topic || null,
      });
      printProgressReport(report);
      return;
    }

    const engine = new LiveLearnEngine({
      openaiClient: new OpenAI(),
      generationModel: args.generationModel,
      retrieval: new NotesContextProvider({
        notesFilePath: args.notesFile,
        telegramChatId: args.telegramChatId,
        studyNotesTable: args.studyNotesTable,
        progressHook: printStatus,
      }),
      remediation: new TinyFishRemediationProvider({
        telegramChatId: args.telegramChatId,
        studyNotesTable: args.studyNotesTable,
        progressHook: null,
      }),
    });
    const pendingRemediations = [];
    let deferredLessonAnnounced = false;

    printBanner();
    console.log(`Topic: ${state.topic}`);
    console.log(`Domain: ${state.domain.label}`);
    printStatus("Building note context...");
    const context = await engine.buildQuestionContext(state);
    printStatus(`Generating ${args.questions} question(s)...`);
    const questionQueue = await engine.generateQuestionSet(state, context, args.questions);

    for (let index = 0; index < questionQueue.length; index += 1) {
      console.log("");
      console.log(`--- Turn ${index + 1} ---`);
      const question = questionQueue[index];
      state.asked_questions.push(question.stem);
      printQuestion(question);

      const userAnswer = (await rl.question("\nYour answer: ")).trim();
      if (EXIT_WORDS.has(userAnswer.toLowerCase())) {
        break;
      }
      if (!userAnswer) {
        console.log("Empty answer received. Stopping.");
        break;
      }

      const evaluation = await engine.evaluateAnswer(question, userAnswer);
      printFeedback(evaluation);

      if (evaluation.verdict === "correct") {
        state.correct_streak += 1;
      } else {
        state.correct_streak = 0;
        const remediationState = {
          topic: state.topic,
          domain: state.domain,
        };
        const queuedTask = engine.buildRemediationContext(remediationState, question, evaluation);
        pendingRemediations.push({
          turnNumber: index + 1,
          question,
          evaluation,
          promise: queuedTask,
        });
        if (!deferredLessonAnnounced) {
          printStatus("A post-quiz micro-lesson is being prepared in the background. It will be shown here after the quiz.");
          deferredLessonAnnounced = true;
        }
        printStatus(`Queued post-quiz remediation for Turn ${index + 1}.`);
      }

      state.turn_history.push({
        question: question.stem,
        verdict: evaluation.verdict,
        misconception_tags: evaluation.misconception_tags || [],
      });

      await progressStore.appendAttempt({
        learner_id: args.learnerId,
        topic: state.topic,
        timestamp: new Date().toISOString(),
        question: question.stem,
        answer_text: userAnswer,
        verdict: evaluation.verdict,
        score: Number(evaluation.score || 0),
        misconception_tags: evaluation.misconception_tags || [],
        missing_points: evaluation.missing_points || [],
        source_urls: question.source_urls || [],
        notes_source_ref: args.notesFile,
        microlesson_used: evaluation.verdict !== "correct",
        microlesson_source: evaluation.verdict !== "correct" ? "tinyfish" : null,
        metadata: {
          generation_model: args.generationModel,
          telegram_chat_id: args.telegramChatId,
        },
      });

      if (index < questionQueue.length - 1) {
        const nextStep = (await rl.question("\nPress Enter for the next question, or type 'quit' to stop: ")).trim();
        if (EXIT_WORDS.has(nextStep.toLowerCase())) {
          break;
        }
      }
    }

    console.log("");
    console.log("Session summary");
    console.log(wrapBlock(`Questions attempted: ${state.turn_history.length}`, 2));
    if (state.turn_history.length > 0) {
      const counts = {};
      for (const record of state.turn_history) {
        counts[record.verdict] = (counts[record.verdict] || 0) + 1;
      }
      const summary = Object.entries(counts)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`)
        .join(", ");
      console.log(wrapBlock(`Verdicts: ${summary}`, 2));
    }

    if (pendingRemediations.length > 0) {
      printStatus(`Finishing your post-quiz micro-lesson from ${pendingRemediations.length} queued remediation task(s)...`);
      const settledRemediations = await Promise.allSettled(
        pendingRemediations.map((entry) => entry.promise),
      );

      const successfulEntries = [];
      const failedEntries = [];
      for (let index = 0; index < settledRemediations.length; index += 1) {
        const entry = pendingRemediations[index];
        const result = settledRemediations[index];
        if (result.status === "fulfilled") {
          successfulEntries.push({
            turnNumber: entry.turnNumber,
            question: entry.question,
            evaluation: entry.evaluation,
            context: result.value,
          });
          continue;
        }

        failedEntries.push({
          turnNumber: entry.turnNumber,
          questionStem: entry.question.stem,
          reason: result.reason?.message || result.reason,
        });
      }

      if (successfulEntries.length > 0) {
        printStatus("Synthesizing one consolidated post-quiz micro-lesson...");
        const consolidatedLesson = await engine.buildConsolidatedMicroLesson(state, successfulEntries);
        printConsolidatedMicroLesson(consolidatedLesson);
      }

      if (failedEntries.length > 0) {
        console.log("");
        console.log("Remediation issues");
        for (const entry of failedEntries) {
          console.log(wrapBlock(`Turn ${entry.turnNumber}: ${entry.questionStem}`, 2));
          console.log(wrapBlock(`Unable to build remediation: ${entry.reason}`, 2));
        }
      }
    }

    const report = await progressStore.buildReport({
      learnerId: args.learnerId,
      topic: state.topic,
    });
    await progressStore.saveReport(report);
    printProgressReport(report);
  } finally {
    rl.close();
  }
}
