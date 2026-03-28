const SESSION_STORAGE_KEY = "livelearn:web-session-id";
const HISTORY_STORAGE_KEY = "livelearn:topic-history";

const elements = {
  promptInput: document.querySelector("#prompt-input"),
  learnButton: document.querySelector("#learn-button"),
  clearButton: document.querySelector("#clear-button"),
  refreshTopics: document.querySelector("#refresh-topics"),
  topicSelect: document.querySelector("#topic-select"),
  loadTopic: document.querySelector("#load-topic"),
  recapTopic: document.querySelector("#recap-topic"),
  topicHistory: document.querySelector("#topic-history"),
  topicPills: document.querySelector("#topic-pills"),
  statusBadge: document.querySelector("#status-badge"),
  emptyState: document.querySelector("#empty-state"),
  lessonPanel: document.querySelector("#lesson-panel"),
  lessonKicker: document.querySelector("#lesson-kicker"),
  lessonTopic: document.querySelector("#lesson-topic"),
  lessonOverview: document.querySelector("#lesson-overview"),
  speedWord: document.querySelector("#speed-word"),
  speedToggle: document.querySelector("#speed-toggle"),
  speedReset: document.querySelector("#speed-reset"),
  speedRange: document.querySelector("#speed-range"),
  speedValue: document.querySelector("#speed-value"),
  speedSource: document.querySelector("#speed-source"),
  speedSourceSelect: document.querySelector("#speed-source-select"),
  speedWordCount: document.querySelector("#speed-word-count"),
  speedIndex: document.querySelector("#speed-index"),
  quizStatus: document.querySelector("#quiz-status"),
  quizThread: document.querySelector("#quiz-thread"),
  quizForm: document.querySelector("#quiz-form"),
  quizInput: document.querySelector("#quiz-input"),
  quizClear: document.querySelector("#quiz-clear"),
  quizCount: document.querySelector("#quiz-count"),
  quizStart: document.querySelector("#quiz-start"),
  quizMicrolesson: document.querySelector("#quiz-microlesson"),
  quizReport: document.querySelector("#quiz-report"),
  notesSections: document.querySelector("#notes-sections"),
  sourcesList: document.querySelector("#sources-list"),
  visualList: document.querySelector("#visual-list"),
  nextTopics: document.querySelector("#next-topics"),
  warnings: document.querySelector("#warnings"),
  saveCopy: document.querySelector("#save-copy"),
  currentStreak: document.querySelector("#current-streak"),
  todayTotal: document.querySelector("#today-total")
};

const state = {
  sessionId: getOrCreateSessionId(),
  topics: [],
  history: loadLocalHistory(),
  previewMode: false,
  speedReaderWords: [],
  speedReaderIndex: 0,
  speedReaderTimer: null,
  speedReaderPlaying: false,
  speedReaderSource: "lesson",
  speedReaderPayloads: {
    lesson: "",
    quiz: "",
    microLesson: "",
    report: ""
  },
  quizMessages: [],
  quizReady: false,
  quizStatusLabel: "Standby",
  quizCurrentTopic: "",
  quizCurrentQuestionIndex: 0,
  quizQuestions: [],
  quizAttempts: [],
  quizQuestionCount: 5,
  quizSessionComplete: false
};

const PREVIEW_PAYLOAD = {
  research: {
    topic: "Machine Learning",
    overview: "Machine learning is the practice of training systems to detect patterns in data so they can make predictions, classify inputs, and improve task performance without being manually programmed for every case.",
    learningContext: {
      requestedStyle: "standard",
      availableMinutes: 12
    },
    notes: [
      {
        title: "What it really is",
        points: [
          "The model learns a mapping from inputs to outputs using examples instead of fixed if-else rules.",
          "Training data shapes the behaviour, so data quality matters almost as much as model choice.",
          "The goal is not just accuracy, but generalisation: performing well on new unseen data."
        ]
      },
      {
        title: "Main branches",
        points: [
          "Supervised learning uses labelled data for prediction tasks like spam detection or price forecasting.",
          "Unsupervised learning looks for hidden structure, such as clustering users into similar groups.",
          "Reinforcement learning optimises decisions over time using rewards and penalties."
        ]
      },
      {
        title: "Where learners usually get stuck",
        points: [
          "People often confuse memorising the training set with true model understanding.",
          "Overfitting happens when the model becomes too specialised to the training examples.",
          "Evaluation metrics depend on the task, so one metric rarely tells the whole story."
        ]
      }
    ],
    sources: [
      {
        title: "TinyFish live-source result",
        url: "https://docs.tinyfish.ai/"
      },
      {
        title: "Open educational reference",
        url: "https://en.wikipedia.org/wiki/Machine_learning"
      }
    ],
    nextTopics: [
      "Model evaluation",
      "Overfitting and regularisation",
      "Neural networks"
    ]
  },
  warnings: [
    "Preview mode is active. This interface is running without the backend, so this lesson is mocked for design review."
  ],
  visualAssets: [
    {
      title: "Learning flow",
      kind: "jpg",
      url: "#"
    },
    {
      title: "Concept map",
      kind: "pdf",
      url: "#"
    }
  ],
  quiz: {
    status: "Awaiting quiz push",
    messages: [
      {
        role: "bot",
        text: "Quick check: In one sentence, what is machine learning mainly trying to do?"
      },
      {
        role: "system",
        text: "When quiz support is fully wired, pushed questions, user replies, scoring, and weak-point follow-ups will all appear in this thread."
      }
    ],
    questionCount: 5,
    microLesson: {
      headline: "Post-quiz micro-lesson will land here",
      items: [
        "Alternative explanations can be grouped into one short remediation pack.",
        "Worked examples and common confusion notes can be condensed after the session.",
        "Next steps can point the learner toward the exact weak concepts TinyFish should research deeper."
      ]
    },
    report: {
      attempts: 12,
      recentAccuracy: 0.74,
      improving: ["classification basics", "evaluation metrics"],
      attention: ["overfitting", "bias vs variance"]
    }
  }
};

const AI_MACHINE_LEARNING_PREVIEW = {
  research: {
    topic: "AI and Machine Learning",
    overview: "Artificial intelligence is the broader goal of building systems that perform tasks requiring human-like intelligence, while machine learning is a subset of AI focused on learning patterns from data. Together, they power systems that classify, predict, generate content, and adapt over time. The most useful beginner insight is this: AI is the wider ambition, and machine learning is one of the strongest modern ways to achieve it.",
    learningContext: {
      requestedStyle: "standard",
      availableMinutes: 12
    },
    notes: [
      {
        title: "Big-picture relationship",
        points: [
          "AI is the umbrella field concerned with intelligent behaviour in machines.",
          "Machine learning is one of the main methods used to build AI systems.",
          "Not all AI is machine learning, but modern AI products rely heavily on machine learning models.",
          "That distinction matters because once you understand the umbrella-field versus subset relationship, a lot of later concepts click into place much faster."
        ]
      },
      {
        title: "Core machine learning branches",
        points: [
          "Supervised learning learns from labelled examples, such as spam detection or medical classification.",
          "Unsupervised learning looks for structure without labels, such as clustering similar customer groups.",
          "Reinforcement learning improves actions through rewards and penalties over repeated interaction.",
          "The fastest way to tell these apart is to ask what type of feedback the system receives while it learns."
        ]
      },
      {
        title: "Why this matters now",
        points: [
          "AI and machine learning drive recommendation systems, fraud detection, language models, image recognition, and decision support tools.",
          "Understanding the difference between AI and machine learning helps learners avoid treating every intelligent-looking system as the same thing.",
          "A strong foundation here makes later topics like neural networks, model evaluation, and bias easier to understand.",
          "It also helps learners ask better questions about safety, explainability, and where human oversight still matters."
        ]
      },
      {
        title: "Common learner weak points",
        points: [
          "People often confuse data fitting with true understanding and generalisation.",
          "A model can perform well on training data but still fail badly on new unseen examples.",
          "Accuracy alone is rarely enough; performance must be judged in the context of the task, risk, and tradeoffs.",
          "Learners also often assume bigger models are always better, even though cost, interpretability, and reliability can matter just as much."
        ]
      },
      {
        title: "How models actually learn",
        points: [
          "A machine learning model improves by seeing many examples and adjusting internal parameters to reduce error.",
          "That makes training an optimisation loop, not a mysterious act of understanding.",
          "Loss functions, gradients, and hyperparameters all exist to control how that improvement process happens.",
          "Once you see learning as repeated adjustment guided by data, the technical vocabulary starts feeling connected instead of random."
        ]
      },
      {
        title: "Data quality and generalisation",
        points: [
          "The quality of the training data strongly shapes how the model behaves later.",
          "A model that only memorises examples is not useful; it needs to generalise to new unseen cases.",
          "Overfitting happens when the model becomes too specialised to the training set and performs worse in the real world.",
          "That is why strong evaluation separates training from testing and checks whether performance holds outside the practice environment."
        ]
      },
      {
        title: "How real AI products are built",
        points: [
          "A real AI product is rarely just a model. It usually includes data pipelines, guardrails, evaluation layers, monitoring, and feedback systems.",
          "Large language models, recommenders, and vision systems all live inside these larger product loops.",
          "That bigger systems view is important because model quality alone does not guarantee a good user outcome."
        ]
      },
      {
        title: "Why feedback loops matter",
        points: [
          "Strong AI systems improve by collecting performance signals, spotting weak points, and refining the next cycle.",
          "That same logic is powerful for education: the next explanation should target what the learner still finds confusing.",
          "When the system knows the weak concepts, it can research and teach more precisely instead of repeating generic notes.",
          "This feedback-loop mindset is what connects AI theory to real adaptive products."
        ]
      }
    ],
    sources: [
      {
        title: "IBM: What is Artificial Intelligence?",
        url: "https://www.ibm.com/topics/artificial-intelligence"
      },
      {
        title: "IBM: What is Machine Learning?",
        url: "https://www.ibm.com/topics/machine-learning"
      }
    ],
    nextTopics: [
      "Neural networks",
      "Model evaluation and metrics",
      "Bias, variance, and overfitting"
    ]
  },
  warnings: [
    "Preview mode is active. This AI and machine learning lesson is a local mock so you can test the frontend smoothly."
  ],
  visualAssets: [
    {
      title: "AI and Machine Learning Relationship",
      kind: "jpg",
      url: "#"
    },
    {
      title: "Learning Loop",
      kind: "pdf",
      url: "#"
    }
  ],
  quiz: {
    status: "Ready for replies",
    messages: [
      {
        role: "bot",
        text: "Turn 1/5\n\nQuestion\nWhat is the clearest difference between AI and machine learning?\n\nWhy now\nThis checks whether the learner can separate the umbrella field from the method inside it."
      },
      {
        role: "system",
        text: "This mock thread matches the newer quiz-remediation flow and lets you test the chatbox UI without backend wiring."
      }
    ],
    questionCount: 5,
    microLesson: {
      headline: "AI and machine learning remediation pack",
      items: [
        "Clarify the umbrella-field versus subset relationship.",
        "Reinforce the difference between learning from data and broader intelligent behaviour.",
        "Use concrete examples like recommendation systems, spam filtering, and reinforcement learning."
      ]
    },
    report: {
      attempts: 8,
      recentAccuracy: 0.71,
      improving: ["AI vs ML distinction", "supervised learning recall"],
      attention: ["generalisation", "overfitting", "evaluation metrics"]
    }
  }
};

function getOrCreateSessionId() {
  const existing = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (existing) {
    return existing;
  }

  const generated = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(SESSION_STORAGE_KEY, generated);
  return generated;
}

function loadLocalHistory() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(HISTORY_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalHistory(history) {
  window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 20)));
}

function pushHistoryEntry(prompt, topic) {
  const normalized = String(topic || "").trim();
  if (!normalized) {
    return;
  }

  const nextHistory = [
    { prompt, topic: normalized },
    ...state.history.filter((entry) => entry.topic.toLowerCase() !== normalized.toLowerCase())
  ].slice(0, 20);

  state.history = nextHistory;
  saveLocalHistory(nextHistory);
  renderTopicSuggestions();
}

function setStatus(label, tone = "idle") {
  elements.statusBadge.textContent = label;
  elements.statusBadge.className = `status-badge ${tone}`;
}

function buildQuery(pathname, params = {}) {
  const url = new URL(pathname, window.location.origin);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  });
  return url.toString();
}

async function apiFetch(pathname, options = {}) {
  const response = await fetch(pathname, options);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data;
}

function renderTopicSuggestions() {
  const historyTopics = state.history.map((entry) => entry.topic);
  const serverTopics = state.topics.map((record) => record.topic);
  const mergedTopics = [...new Set([...serverTopics, ...historyTopics])].filter(Boolean);

  elements.topicHistory.innerHTML = mergedTopics
    .map((topic) => `<option value="${escapeHtml(topic)}"></option>`)
    .join("");

  elements.topicSelect.innerHTML = [
    '<option value="">Choose a saved topic</option>',
    ...state.topics.map((record) => (
      `<option value="${escapeHtml(record.topic)}">${escapeHtml(record.topic)} (${escapeHtml(record.session_label || "saved")})</option>`
    ))
  ].join("");

  elements.topicPills.innerHTML = mergedTopics.slice(0, 8).map((topic) => (
    `<button class="topic-pill" type="button" data-topic="${escapeHtml(topic)}">${escapeHtml(topic)}</button>`
  )).join("");
}

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderWarnings(warnings = []) {
  elements.warnings.innerHTML = warnings.length
    ? warnings.map((warning) => `<div class="warning-card">${escapeHtml(warning)}</div>`).join("")
    : "";
}

function buildQuizPreviewQuestions(topic, count = 5) {
  const safeTopic = topic || "this topic";
  const questionBank = [
    `In your own words, what is the main goal of ${safeTopic}?`,
    `What is one common confusion or misconception people have about ${safeTopic}?`,
    `Give one applied example that shows where ${safeTopic} matters in practice.`,
    `What is the difference between the core idea of ${safeTopic} and a nearby concept?`,
    `If you had to explain ${safeTopic} to a beginner in one short paragraph, what would you say?`,
    `What part of ${safeTopic} still feels least clear to you right now?`,
    `What is one tradeoff or limitation inside ${safeTopic}?`,
    `What should a learner study next after understanding the basics of ${safeTopic}?`,
    `Why does accuracy alone not fully capture understanding in ${safeTopic}?`,
    `What kind of mistake would show that someone memorized ${safeTopic} without really understanding it?`
  ];

  return questionBank.slice(0, Math.max(1, count)).map((stem, index) => ({
    stem,
    whyNow: index === 0
      ? "Start with the core idea before moving into weak points."
      : "This follow-up probes understanding, confusion, and transfer."
  }));
}

function isAiMachineLearningPrompt(text) {
  const normalized = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  return normalized === "ai and machine learning"
    || normalized === "ai machine learning"
    || normalized === "artificial intelligence and machine learning"
    || normalized.endsWith(" ai and machine learning")
    || normalized.endsWith(" artificial intelligence and machine learning");
}

function renderQuizThread() {
  const messages = state.quizMessages.length
    ? state.quizMessages
    : [
        {
          role: "bot",
          text: "The next pushed quiz will appear here as a chat prompt."
        },
        {
          role: "system",
          text: "This area is ready for question prompts, answer replies, grading feedback, and weak-point follow-ups."
        }
      ];

  elements.quizThread.innerHTML = messages.map((message) => `
    <article class="quiz-message ${escapeHtml(message.role)}">
      <span class="quiz-role">${message.role === "user"
        ? "Your Reply"
        : message.role === "system"
          ? "Prepared Flow"
          : "Live&Learn Quiz"}</span>
      <p>${escapeHtml(message.text)}</p>
    </article>
  `).join("");

  elements.quizStatus.textContent = state.quizStatusLabel || (state.quizReady ? "Ready for replies" : "Standby");
  setSpeedReaderPayloads({
    quiz: buildSpeedReaderQuizText(messages)
  });
}

function setQuizState({ status = "Standby", messages = [], ready = false }) {
  state.quizMessages = messages;
  state.quizReady = ready;
  state.quizStatusLabel = status;
  renderQuizThread();
}

function renderQuizSupport({ microLesson = null, report = null } = {}) {
  if (microLesson?.headline || (Array.isArray(microLesson?.items) && microLesson.items.length)) {
    elements.quizMicrolesson.innerHTML = [
      microLesson.headline ? `<p><strong>${escapeHtml(microLesson.headline)}</strong></p>` : "",
      Array.isArray(microLesson.items) && microLesson.items.length
        ? `<ul>${microLesson.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
        : ""
    ].filter(Boolean).join("");
  } else {
    elements.quizMicrolesson.innerHTML = "<p>When the learner misses concepts, the consolidated micro-lesson will appear here with alternative explanations, worked examples, common confusion, and next steps.</p>";
  }

  if (report) {
    elements.quizReport.innerHTML = `
      <ul>
        <li>Attempts tracked: ${escapeHtml(String(report.attempts ?? 0))}</li>
        <li>Recent accuracy: ${escapeHtml(String(report.recentAccuracy ?? 0))}</li>
        <li>Improving areas: ${escapeHtml((report.improving || []).join(", ") || "None yet")}</li>
        <li>Needs attention: ${escapeHtml((report.attention || []).join(", ") || "None yet")}</li>
      </ul>
    `;
  } else {
    elements.quizReport.innerHTML = "<p>Accuracy trends, improving areas, and tags that still need attention will be summarized here after the quiz session finishes.</p>";
  }

  setSpeedReaderPayloads({
    microLesson: buildSpeedReaderMicroLessonText(microLesson),
    report: buildSpeedReaderReportText(report)
  });
}

function resetQuizSessionView(topic, quizConfig = {}) {
  state.quizCurrentTopic = topic || "";
  state.quizCurrentQuestionIndex = 0;
  state.quizQuestionCount = Number(quizConfig.questionCount || elements.quizCount.value || 5);
  state.quizQuestions = buildQuizPreviewQuestions(topic, state.quizQuestionCount);
  state.quizAttempts = [];
  state.quizSessionComplete = false;

  setQuizState({
    status: quizConfig.status || "Ready for replies",
    ready: true,
    messages: quizConfig.messages || [
      {
        role: "bot",
        text: `Quiz ready for ${topic || "this topic"}. Turn 1/${state.quizQuestions.length}\n\nQuestion\n${state.quizQuestions[0]?.stem || "No question available."}\n\nWhy now\n${state.quizQuestions[0]?.whyNow || ""}`
      },
      {
        role: "system",
        text: "This thread is prepared for free-text answers, grading feedback, queued remediation, and a final micro-lesson."
      }
    ]
  });

  renderQuizSupport({
    microLesson: quizConfig.microLesson || null,
    report: quizConfig.report || null
  });
}

function evaluateQuizAnswer(answer) {
  const normalized = String(answer || "").trim().toLowerCase();
  if (!normalized) {
    return {
      verdict: "incorrect",
      score: 0,
      feedback: "No answer content was detected.",
      missingPoints: ["core idea"],
      misconceptionTags: ["empty-response"]
    };
  }

  if (normalized.length > 140 || /\b(because|therefore|for example|means|difference|tradeoff)\b/.test(normalized)) {
    return {
      verdict: "correct",
      score: 0.86,
      feedback: "Strong answer. You gave enough substance to show working understanding.",
      missingPoints: [],
      misconceptionTags: []
    };
  }

  if (normalized.length > 60) {
    return {
      verdict: "partial",
      score: 0.58,
      feedback: "Decent start, but the explanation still feels surface-level.",
      missingPoints: ["mechanism", "applied example"],
      misconceptionTags: ["needs-depth"]
    };
  }

  return {
    verdict: "incorrect",
    score: 0.24,
    feedback: "This answer is too thin to show reliable understanding yet.",
    missingPoints: ["core idea", "example"],
    misconceptionTags: ["thin-explanation", "low-confidence"]
  };
}

function finalizeQuizPreviewSession() {
  const recentAccuracy = state.quizAttempts.length
    ? Number((state.quizAttempts.reduce((sum, attempt) => sum + attempt.score, 0) / state.quizAttempts.length).toFixed(2))
    : 0;
  const attention = [...new Set(state.quizAttempts.flatMap((attempt) => attempt.misconceptionTags || []))].slice(0, 3);
  const improving = state.quizAttempts.filter((attempt) => attempt.verdict === "correct").length > 0
    ? ["core recall", "response confidence"]
    : [];

  state.quizSessionComplete = true;
  state.quizReady = false;
  state.quizStatusLabel = "Session complete";
  renderQuizThread();
  renderQuizSupport({
    microLesson: {
      headline: `Consolidated micro-lesson for ${state.quizCurrentTopic || "this topic"}`,
      items: [
        attention.length
          ? `Weak areas detected: ${attention.join(", ")}.`
          : "No major weak-point tags were detected in this preview session.",
        "The production quiz flow can bundle alternative explanations and worked examples into one reinforcement pack.",
        "These weak concepts are the exact places where TinyFish remediation can dig deeper with live-source follow-up."
      ]
    },
    report: {
      attempts: state.quizAttempts.length,
      recentAccuracy,
      improving,
      attention
    }
  });
}

function submitQuizAnswer(answer) {
  if (!state.quizReady || !state.quizQuestions.length || state.quizSessionComplete) {
    return;
  }

  const currentQuestion = state.quizQuestions[state.quizCurrentQuestionIndex];
  const evaluation = evaluateQuizAnswer(answer);
  state.quizAttempts.push(evaluation);

  const nextMessages = [
    ...state.quizMessages,
    {
      role: "user",
      text: answer
    },
    {
      role: "bot",
      text: `Verdict: ${evaluation.verdict.toUpperCase()} | Score: ${evaluation.score.toFixed(2)}\n\n${evaluation.feedback}${evaluation.missingPoints.length ? `\n\nMissing points\n- ${evaluation.missingPoints.join("\n- ")}` : ""}`
    }
  ];

  state.quizCurrentQuestionIndex += 1;
  if (state.quizCurrentQuestionIndex < state.quizQuestions.length) {
    const nextQuestion = state.quizQuestions[state.quizCurrentQuestionIndex];
    nextMessages.push({
      role: "system",
      text: evaluation.verdict === "correct"
        ? `Progress saved. Moving to Turn ${state.quizCurrentQuestionIndex + 1}/${state.quizQuestions.length}.`
        : `Queued remediation for this miss. Moving to Turn ${state.quizCurrentQuestionIndex + 1}/${state.quizQuestions.length}.`
    });
    nextMessages.push({
      role: "bot",
      text: `Turn ${state.quizCurrentQuestionIndex + 1}/${state.quizQuestions.length}\n\nQuestion\n${nextQuestion.stem}\n\nWhy now\n${nextQuestion.whyNow}`
    });
    setQuizState({
      status: "Ready for replies",
      ready: true,
      messages: nextMessages
    });
    renderQuizSupport({
      report: {
        attempts: state.quizAttempts.length,
        recentAccuracy: Number((state.quizAttempts.reduce((sum, attempt) => sum + attempt.score, 0) / state.quizAttempts.length).toFixed(2)),
        improving: state.quizAttempts.filter((attempt) => attempt.verdict === "correct").length ? ["answer detail"] : [],
        attention: [...new Set(state.quizAttempts.flatMap((attempt) => attempt.misconceptionTags || []))].slice(0, 3)
      }
    });
    return;
  }

  state.quizMessages = [
    ...nextMessages,
    {
      role: "system",
      text: "Quiz complete. Building the post-quiz micro-lesson and progress report."
    }
  ];
  finalizeQuizPreviewSession();
}

function stripHtml(value) {
  return String(value || "").replace(/<[^>]+>/g, " ");
}

function buildSpeedReaderLessonText(research) {
  return [
    research.topic,
    research.overview,
    ...(research.notes || []).flatMap((section) => [
      section.title,
      ...(section.points || [])
    ]),
    ...(research.nextTopics || [])
  ].filter(Boolean).join(" ");
}

function buildSpeedReaderQuizText(messages = []) {
  return messages
    .map((message) => `${message.role === "user" ? "Your reply" : message.role === "system" ? "System" : "Quiz"} ${message.text}`)
    .join(" ");
}

function buildSpeedReaderMicroLessonText(microLesson = null) {
  if (!microLesson) {
    return "";
  }

  return [
    microLesson.headline,
    ...(microLesson.items || [])
  ].filter(Boolean).join(" ");
}

function buildSpeedReaderReportText(report = null) {
  if (!report) {
    return "";
  }

  return [
    `Attempts tracked ${report.attempts ?? 0}`,
    `Recent accuracy ${report.recentAccuracy ?? 0}`,
    `Improving areas ${(report.improving || []).join(", ")}`,
    `Needs attention ${(report.attention || []).join(", ")}`
  ].filter(Boolean).join(" ");
}

function tokenizeForSpeedReader(text) {
  return stripHtml(text)
    .replace(/[\u2014\u2013]/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean);
}

function getPivotIndex(word) {
  if (word.length <= 1) {
    return 0;
  }
  if (word.length <= 5) {
    return 1;
  }
  if (word.length <= 9) {
    return 2;
  }
  if (word.length <= 13) {
    return 3;
  }
  return 4;
}

function formatSpeedWord(word) {
  const safeWord = escapeHtml(word);
  const pivotIndex = Math.min(getPivotIndex(word), Math.max(0, word.length - 1));
  const before = safeWord.slice(0, pivotIndex);
  const pivot = safeWord.slice(pivotIndex, pivotIndex + 1);
  const after = safeWord.slice(pivotIndex + 1);
  return `${before}<span class="pivot">${pivot}</span>${after}`;
}

function updateSpeedReaderStatus() {
  const sourceLabelMap = {
    lesson: "Lesson mode",
    quiz: "Quiz thread",
    microLesson: "Micro-lesson",
    report: "Progress report"
  };
  elements.speedSource.textContent = sourceLabelMap[state.speedReaderSource] || "Lesson mode";
  elements.speedWordCount.textContent = `${state.speedReaderWords.length} words`;
  const current = state.speedReaderWords.length
    ? Math.min(state.speedReaderIndex + 1, state.speedReaderWords.length)
    : 0;
  elements.speedIndex.textContent = `${current} / ${state.speedReaderWords.length}`;
  elements.speedToggle.textContent = state.speedReaderPlaying ? "Pause" : "Play";
}

function stopSpeedReaderPlayback() {
  if (state.speedReaderTimer) {
    window.clearTimeout(state.speedReaderTimer);
    state.speedReaderTimer = null;
  }
  state.speedReaderPlaying = false;
  updateSpeedReaderStatus();
}

function showCurrentSpeedWord() {
  const currentWord = state.speedReaderWords[state.speedReaderIndex] || "Ready";
  elements.speedWord.innerHTML = formatSpeedWord(currentWord);
  updateSpeedReaderStatus();
}

function getCurrentDelay(word) {
  const baseDelay = 60000 / Number(elements.speedRange.value || 360);
  const punctuationPause = /[.,:;!?]$/.test(word) ? 1.8 : 1;
  const lengthPause = word.length >= 9 ? 1.35 : word.length >= 6 ? 1.15 : 1;
  return baseDelay * punctuationPause * lengthPause;
}

function queueNextSpeedWord() {
  if (!state.speedReaderPlaying) {
    return;
  }

  const currentWord = state.speedReaderWords[state.speedReaderIndex];
  if (!currentWord) {
    stopSpeedReaderPlayback();
    return;
  }

  showCurrentSpeedWord();

  const delay = getCurrentDelay(currentWord);
  state.speedReaderTimer = window.setTimeout(() => {
    state.speedReaderIndex += 1;
    if (state.speedReaderIndex >= state.speedReaderWords.length) {
      state.speedReaderIndex = Math.max(0, state.speedReaderWords.length - 1);
      stopSpeedReaderPlayback();
      showCurrentSpeedWord();
      return;
    }
    queueNextSpeedWord();
  }, delay);
}

function setSpeedReaderContent(text) {
  stopSpeedReaderPlayback();
  state.speedReaderWords = tokenizeForSpeedReader(text);
  state.speedReaderIndex = 0;
  if (!state.speedReaderWords.length) {
    elements.speedWord.textContent = "Ready";
  } else {
    showCurrentSpeedWord();
  }
  updateSpeedReaderStatus();
}

function applySpeedReaderSource(sourceKey = "lesson") {
  const normalizedKey = state.speedReaderPayloads[sourceKey] ? sourceKey : "lesson";
  state.speedReaderSource = normalizedKey;
  elements.speedSourceSelect.value = normalizedKey;
  setSpeedReaderContent(state.speedReaderPayloads[normalizedKey] || "");
}

function setSpeedReaderPayloads(payloads) {
  state.speedReaderPayloads = {
    ...state.speedReaderPayloads,
    ...payloads
  };
  applySpeedReaderSource(state.speedReaderSource);
}

function toggleSpeedReaderPlayback() {
  if (!state.speedReaderWords.length) {
    return;
  }

  if (state.speedReaderPlaying) {
    stopSpeedReaderPlayback();
    return;
  }

  state.speedReaderPlaying = true;
  updateSpeedReaderStatus();
  queueNextSpeedWord();
}

function resetSpeedReader() {
  stopSpeedReaderPlayback();
  state.speedReaderIndex = 0;
  showCurrentSpeedWord();
}

function renderList(target, items, emptyCopy, mapItem) {
  if (!items.length) {
    target.innerHTML = `<li>${escapeHtml(emptyCopy)}</li>`;
    return;
  }

  target.innerHTML = items.map(mapItem).join("");
}

function renderLesson(payload) {
  const { research, visualAssets = [], warnings = [] } = payload;
  const style = research.learningContext?.requestedStyle || "standard";
  const paceLabel = style === "quick"
    ? "Quick lesson"
    : style === "detailed"
      ? "In-depth lesson"
      : "Focused lesson";

  elements.emptyState.classList.add("hidden");
  elements.lessonPanel.classList.remove("hidden");
  elements.lessonKicker.textContent = paceLabel;
  elements.lessonTopic.textContent = research.topic || "Untitled topic";
  elements.lessonOverview.textContent = research.overview || "No overview available.";

  elements.notesSections.innerHTML = (research.notes || []).length
    ? research.notes.map((section) => `
      <div class="note-section">
        <h4>${escapeHtml(section.title || "Untitled section")}</h4>
        <ul class="bullet-list">
          ${(section.points || []).map((point) => `<li>${escapeHtml(point)}</li>`).join("")}
        </ul>
      </div>
    `).join("")
    : "<p>No notes were returned.</p>";

  renderList(
    elements.sourcesList,
    research.sources || [],
    "No sources available yet.",
    (source) => `<li><a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">${escapeHtml(source.title || source.url)}</a></li>`
  );

  renderList(
    elements.visualList,
    visualAssets,
    "No visual assets available yet.",
    (asset) => `<li><a href="${escapeHtml(asset.url)}" target="_blank" rel="noreferrer">${escapeHtml(asset.title || "Visual")} (${escapeHtml((asset.kind || "").toUpperCase())})</a></li>`
  );

  renderList(
    elements.nextTopics,
    research.nextTopics || [],
    "No follow-up topics yet.",
    (topic) => `<li>${escapeHtml(topic)}</li>`
  );

  renderWarnings(warnings);
  setSpeedReaderPayloads({
    lesson: buildSpeedReaderLessonText(research)
  });
  resetQuizSessionView(research.topic, payload.quiz || {});
}

function renderRecap(record) {
  elements.emptyState.classList.add("hidden");
  elements.lessonPanel.classList.remove("hidden");
  elements.lessonKicker.textContent = "Quick recap";
  elements.lessonTopic.textContent = record.topic || "Saved topic";
  elements.lessonOverview.textContent = record.study_summary || record.overview || "No recap available.";
  elements.notesSections.innerHTML = (record.note_outline || []).length
    ? `
      <div class="note-section">
        <h4>Core ideas</h4>
        <ul class="bullet-list">
          ${record.note_outline.map((item) => `<li>${escapeHtml(item.title)}</li>`).join("")}
        </ul>
      </div>
    `
    : "<p>No saved outline yet.</p>";

  renderList(
    elements.sourcesList,
    [],
    "Use the original lesson for full source links.",
    () => ""
  );
  renderList(
    elements.visualList,
    [],
    "Open the full lesson again to access visuals.",
    () => ""
  );
  renderList(
    elements.nextTopics,
    record.next_topics || [],
    "No follow-up topics saved yet.",
    (topic) => `<li>${escapeHtml(topic)}</li>`
  );
  renderWarnings([]);
  setSpeedReaderPayloads({
    lesson: [
      record.topic,
      record.study_summary || record.overview,
      ...(record.note_outline || []).map((item) => item.title),
      ...(record.next_topics || [])
    ].filter(Boolean).join(" ")
  });
  resetQuizSessionView(record.topic, {
    status: "Recap mode",
    questionCount: elements.quizCount.value || 5,
    messages: [
      {
        role: "bot",
        text: `Turn 1/${elements.quizCount.value || 5}\n\nQuestion\nWhat do you still remember most clearly about ${record.topic}?\n\nWhy now\nStart by activating recall before the remediation loop begins.`
      },
      {
        role: "system",
        text: "This recap thread is ready for the same quiz-reply flow used after a full lesson."
      }
    ]
  });
}

async function refreshTopics() {
  try {
    const data = await apiFetch(buildQuery("/api/topics", { session: state.sessionId }));
    state.topics = Array.isArray(data.topics) ? data.topics : [];
    renderTopicSuggestions();
  } catch {
    state.previewMode = true;
    state.topics = [
      {
        topic: "Machine Learning",
        session_label: "3 sessions",
        study_summary: PREVIEW_PAYLOAD.research.overview,
        note_outline: PREVIEW_PAYLOAD.research.notes.map((section) => ({ title: section.title })),
        next_topics: PREVIEW_PAYLOAD.research.nextTopics
      },
      {
        topic: "Chicken Machines",
        session_label: "1 session",
        study_summary: "A quirky test topic for checking how the UI handles unusual prompts.",
        note_outline: [
          { title: "Why this topic is useful for testing" },
          { title: "How Live&Learn structures notes" }
        ],
        next_topics: ["Automation systems", "Applied design"]
      }
    ];
    renderTopicSuggestions();
  }
}

async function refreshStreak() {
  try {
    const data = await apiFetch(buildQuery("/api/streak", { session: state.sessionId }));
    const streak = data.streak || {};
    elements.currentStreak.textContent = `${streak.currentStreakDays || 0} day${(streak.currentStreakDays || 0) === 1 ? "" : "s"}`;
    const todayTotal = (streak.todayLearnSessions || 0) + (streak.todayQuizCompletions || 0);
    elements.todayTotal.textContent = `${todayTotal} session${todayTotal === 1 ? "" : "s"}`;
  } catch {
    state.previewMode = true;
    elements.currentStreak.textContent = "4 days";
    elements.todayTotal.textContent = "2 sessions";
  }
}

function renderPreviewFromPrompt(prompt) {
  const topic = prompt
    .replace(/^\/learn\s+/i, "")
    .replace(/^i have \d+\s*(mins?|minutes?|hours?|hrs?)\s+to\s+learn\s+about\s+/i, "")
    .replace(/^teach me (indepth|in depth) about\s+/i, "")
    .trim() || PREVIEW_PAYLOAD.research.topic;

  const isQuick = /\b(5\s*m|quick|crash course|brief|short)\b/i.test(prompt);
  const isDetailed = /\b(indepth|in depth|deep|detailed|masterclass)\b/i.test(prompt);
  const requestedStyle = isQuick ? "quick" : isDetailed ? "detailed" : "standard";

  const payload = JSON.parse(JSON.stringify(
    isAiMachineLearningPrompt(topic) ? AI_MACHINE_LEARNING_PREVIEW : PREVIEW_PAYLOAD
  ));
  payload.research.topic = topic
    .split(" ")
    .map((word) => word ? `${word[0].toUpperCase()}${word.slice(1)}` : word)
    .join(" ");
  payload.research.learningContext.requestedStyle = requestedStyle;
  payload.research.overview = requestedStyle === "quick"
    ? `${payload.research.topic} in a hurry: focus on what it is, where it is used, and the one mistake beginners make most often.`
    : requestedStyle === "detailed"
      ? `${payload.research.topic} explained with more depth: the core idea, the internal logic, the common failure points, and the next concepts a serious learner should tackle.`
      : payload.research.overview;
  payload.warnings = [
    "Preview mode is active. You are viewing a frontend-only mock response because the backend is intentionally offline."
  ];
  payload.quiz = {
    status: "Ready for replies",
    questionCount: 5,
    messages: [
      {
        role: "bot",
        text: requestedStyle === "quick"
          ? `Turn 1/5\n\nQuestion\nQuick quiz: give the core idea behind ${payload.research.topic} in one line.\n\nWhy now\nStart with the smallest high-signal explanation first.`
          : `Turn 1/5\n\nQuestion\nReflection check: which part of ${payload.research.topic} still feels weakest to you right now?\n\nWhy now\nThe remediation loop needs a weak-point signal to sharpen follow-up research.`
      },
      {
        role: "system",
        text: "This quiz chat lane is prepped for the upstream bot-pushed quiz flow: setup, answer, verdict, remediation, micro-lesson, and report."
      }
    ],
    microLesson: PREVIEW_PAYLOAD.quiz.microLesson,
    report: PREVIEW_PAYLOAD.quiz.report
  };

  if (requestedStyle === "quick") {
    payload.research.notes = payload.research.notes.slice(0, 2);
    if (isAiMachineLearningPrompt(topic)) {
      payload.research.overview = "AI is the broad field of intelligent systems, and machine learning is one of its most important data-driven methods. In short: AI is the wider goal, machine learning is a major way to achieve it.";
    }
  }

  if (requestedStyle === "detailed") {
    payload.research.notes.push({
      title: "How the feedback loop sharpens the next lesson",
      points: [
        "A later quiz can flag specific weak concepts instead of repeating the whole topic.",
        "Those weak areas are meant to be fed back into TinyFish for deeper targeted research.",
        "That makes the next learning cycle more focused and more useful than a generic recap."
      ]
    });
    if (isAiMachineLearningPrompt(topic)) {
      payload.research.overview = "Artificial intelligence is the broader ambition of creating systems that can reason, decide, perceive, or generate in ways we associate with intelligent behaviour, while machine learning is the most influential modern technique for achieving those abilities through data-driven learning. A deeper understanding comes from separating the goals, the methods, the data assumptions, and the evaluation criteria instead of treating AI as one single thing.";
    }
  }

  return payload;
}

async function submitPrompt() {
  const prompt = elements.promptInput.value.trim();
  if (!prompt) {
    setStatus("Type a topic first", "idle");
    elements.promptInput.focus();
    return;
  }

  setStatus("Researching now", "loading");
  elements.learnButton.disabled = true;

  try {
    if (state.previewMode) {
      const previewData = renderPreviewFromPrompt(prompt);
      renderLesson(previewData);
      pushHistoryEntry(prompt, previewData.research.topic || prompt);
      setStatus("Preview lesson ready", "success");
      return;
    }

    const data = await apiFetch("/api/learn", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        sessionId: state.sessionId,
        prompt
      })
    });

    renderLesson(data);
    state.topics = Array.isArray(data.topics) ? data.topics : state.topics;
    pushHistoryEntry(prompt, data.research?.topic || prompt);
    renderTopicSuggestions();
    await refreshStreak();
    setStatus("Lesson ready", "success");
  } catch (error) {
    renderWarnings([error.message]);
    setStatus("Something broke", "idle");
  } finally {
    elements.learnButton.disabled = false;
  }
}

async function loadRecap(topic) {
  if (!topic) {
    setStatus("Pick a saved topic first", "idle");
    return;
  }

  setStatus("Loading recap", "loading");
  try {
    if (state.previewMode) {
      const record = state.topics.find((item) => item.topic === topic);
      if (record) {
        renderRecap(record);
        setStatus("Preview recap ready", "success");
        return;
      }
    }

    const data = await apiFetch(buildQuery("/api/recap", {
      session: state.sessionId,
      topic
    }));
    renderRecap(data.record);
    setStatus("Recap ready", "success");
  } catch (error) {
    renderWarnings([error.message]);
    setStatus("Could not load recap", "idle");
  }
}

function bindEvents() {
  elements.learnButton.addEventListener("click", submitPrompt);
  elements.clearButton.addEventListener("click", () => {
    elements.promptInput.value = "";
    elements.promptInput.focus();
  });
  elements.refreshTopics.addEventListener("click", async () => {
    await refreshTopics();
    setStatus("Topics refreshed", "success");
  });
  elements.loadTopic.addEventListener("click", () => {
    if (elements.topicSelect.value) {
      elements.promptInput.value = elements.topicSelect.value;
      elements.promptInput.focus();
    }
  });
  elements.recapTopic.addEventListener("click", () => loadRecap(elements.topicSelect.value));
  elements.saveCopy.addEventListener("click", async () => {
    const text = elements.lessonOverview.textContent.trim();
    if (!text) {
      return;
    }
    await navigator.clipboard.writeText(text);
    setStatus("Overview copied", "success");
  });
  elements.quizStart.addEventListener("click", () => {
    const currentTopic = elements.lessonTopic.textContent.trim() || elements.promptInput.value.trim() || "this topic";
    resetQuizSessionView(currentTopic, {
      status: "Ready for replies",
      questionCount: Number(elements.quizCount.value || 5)
    });
  });
  elements.speedToggle.addEventListener("click", toggleSpeedReaderPlayback);
  elements.speedReset.addEventListener("click", resetSpeedReader);
  elements.speedRange.addEventListener("input", () => {
    elements.speedValue.textContent = elements.speedRange.value;
    if (state.speedReaderPlaying) {
      stopSpeedReaderPlayback();
      state.speedReaderPlaying = true;
      updateSpeedReaderStatus();
      queueNextSpeedWord();
    }
  });
  elements.speedSourceSelect.addEventListener("change", () => {
    applySpeedReaderSource(elements.speedSourceSelect.value);
  });
  elements.quizForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const answer = elements.quizInput.value.trim();
    if (!answer) {
      return;
    }
    submitQuizAnswer(answer);
    elements.quizInput.value = "";
  });
  elements.quizClear.addEventListener("click", () => {
    elements.quizInput.value = "";
    elements.quizInput.focus();
  });
  elements.promptInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      submitPrompt();
    }
  });

  document.addEventListener("click", (event) => {
    const shortcut = event.target.closest(".shortcut-chip");
    if (shortcut) {
      elements.promptInput.value = shortcut.dataset.prompt || "";
      elements.promptInput.focus();
      return;
    }

    const topicPill = event.target.closest(".topic-pill");
    if (topicPill) {
      elements.promptInput.value = topicPill.dataset.topic || "";
      elements.promptInput.focus();
    }
  });
}

async function init() {
  bindEvents();
  elements.speedValue.textContent = elements.speedRange.value;
  elements.speedSourceSelect.value = state.speedReaderSource;
  updateSpeedReaderStatus();
  renderQuizThread();
  renderQuizSupport();
  renderTopicSuggestions();
  await Promise.allSettled([refreshTopics(), refreshStreak()]);
  if (state.previewMode) {
    renderLesson(PREVIEW_PAYLOAD);
    setStatus("Preview mode", "idle");
  }
}

init().catch((error) => {
  console.error(error);
  state.previewMode = true;
  renderLesson(PREVIEW_PAYLOAD);
  setStatus("Preview mode", "idle");
});
