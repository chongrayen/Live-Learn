import { TEST_MATERIAL_RESEARCH, buildTestMaterialResearch } from "./fixtures/testmaterial.js";

function extractRunId(event) {
  return event?.run_id
    || event?.runId
    || event?.data?.run_id
    || event?.data?.runId
    || null;
}

function normalizeResearchResponse(topic, data, learningContext) {
  const rawResult = data?.resultJson ?? data?.result ?? data;
  let normalizedData = rawResult;

  if (typeof normalizedData === "string") {
    try {
      normalizedData = JSON.parse(normalizedData);
    } catch {
      normalizedData = {
        topic,
        overview: normalizedData,
        notes: []
      };
    }
  }

  if (!normalizedData || typeof normalizedData !== "object") {
    normalizedData = {};
  }

  const normalizedNotes = Array.isArray(normalizedData.notes)
    ? normalizedData.notes.map((section, index) => {
        if (typeof section === "string") {
          return {
            title: `Notes ${index + 1}`,
            points: [section]
          };
        }

        return {
          title: section?.title || `Notes ${index + 1}`,
          points: Array.isArray(section?.points)
            ? section.points
            : typeof section?.content === "string"
              ? [section.content]
              : []
        };
      })
    : [];

  return {
    topic: normalizedData.topic || topic,
    overview: normalizedData.overview || `Here is a university-level overview of ${topic}.`,
    notes: normalizedNotes,
    visuals: Array.isArray(normalizedData.visuals)
      ? normalizedData.visuals
      : Array.isArray(normalizedData.diagrams)
        ? normalizedData.diagrams.map((item) => ({
            title: item?.title || "Visual",
            mermaid: typeof item?.mermaid === "string"
              ? item.mermaid
              : typeof item?.diagram === "string"
                ? item.diagram
                : "",
            explanation: item?.explanation || ""
          }))
        : [],
    sources: Array.isArray(normalizedData.sources) ? normalizedData.sources : [],
    learningContext,
    nextTopics: Array.isArray(normalizedData.next_topics)
      ? normalizedData.next_topics
      : Array.isArray(normalizedData.nextTopics)
        ? normalizedData.nextTopics
        : []
  };
}

function buildAuthHeaders({ apiKey, authMode, authHeader }) {
  if (!apiKey) {
    return {};
  }

  if (authMode === "x-api-key" || authMode === "raw") {
    return {
      [authHeader]: apiKey
    };
  }

  return {
    [authHeader]: `Bearer ${apiKey}`
  };
}

function buildRequestPayload(topic, learningContext, maxWebsites = 0, assistantStyle = null) {
  const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(topic)}`;
  const notePlan = learningContext.requestedStyle === "quick"
    ? {
        brevityHint: "Still keep it academically meaningful, but compress it into the highest-yield version.",
        structureHint: "Write a fast recap for a learner with limited time: 1 short overview paragraph, 2 to 4 note sections, and 2 to 4 bullets per section.",
        visualHint: "Prefer one simple high-yield visual.",
        energyHint: "Use punchy, commute-friendly language with short sentences and clear takeaways."
      }
    : learningContext.requestedStyle === "detailed"
      ? {
          brevityHint: "Provide a rigorous, detailed explanation with strong conceptual depth.",
          structureHint: "Write a long-form deep lesson: 4 to 7 note sections, each with 4 to 7 substantial bullets that explain mechanisms, tradeoffs, terminology, and deeper understanding.",
          visualHint: "Create 2 strong visuals if useful, including concept maps or process diagrams.",
          energyHint: "Keep it engaging and vivid even when detailed. Avoid dry textbook phrasing."
        }
      : {
          brevityHint: "Provide substantial depth with clear structure.",
          structureHint: "Write a balanced lesson: 3 to 5 note sections with 3 to 5 bullets per section.",
          visualHint: "Create 1 to 2 useful visuals.",
          energyHint: "Keep the writing lively, scannable, and easy to absorb on the go."
        };
  const timeHint = learningContext.availableMinutes
    ? `The learner has about ${learningContext.availableMinutes} minutes available.`
    : "";

  return {
    url: searchUrl,
    goal: [
      `Research the topic "${topic}" from the search results and the most relevant trustworthy pages.`,
      "Prioritize official documentation, universities, educational sites, and reputable technical publications.",
      "The audience is university level and wants study materials adjusted to the requested pace.",
      assistantStyle?.toneInstruction || "",
      "Explain mechanisms, relationships, tradeoffs, definitions, and important subcomponents clearly.",
      "Write for a distracted learner reading on the way to work: high signal, low fluff, short sentences, punchy bullets, and strong emphasis on what matters.",
      notePlan.structureHint,
      notePlan.energyHint,
      "If the user asked for a quick recap, favor fewer sections and only the highest-yield points. If the user asked for deep learning, make the notes longer, richer, and more intellectually demanding.",
      `Create Mermaid-based visual study assets using valid Mermaid syntax. ${notePlan.visualHint}`,
      "The visuals must be suitable for rendering into PDF and JPEG files.",
      "Make the notes suitable for deep study and revision.",
      maxWebsites > 0
        ? `For this testing run, inspect at most ${maxWebsites} websites in total before returning the result. Stop after that even if more sources are available.`
        : "Use as many relevant sources as needed for a strong result.",
      notePlan.brevityHint,
      timeHint,
      "Return strict JSON with this exact shape:",
      "{\"topic\":\"string\",\"overview\":\"string\",\"notes\":[{\"title\":\"string\",\"points\":[\"string\"]}],\"visuals\":[{\"title\":\"string\",\"mermaid\":\"string\",\"explanation\":\"string\"}],\"sources\":[{\"title\":\"string\",\"url\":\"string\"}],\"next_topics\":[\"string\"]}"
    ].filter(Boolean).join(" "),
    browser_profile: "stealth",
    api_integration: "telegram-bot"
  };
}

function buildFallbackResearch(topic, learningContext, errorMessage = "") {
  const paceText = learningContext.requestedStyle === "quick"
    ? "Keep it concise and easy to skim."
    : learningContext.requestedStyle === "detailed"
      ? "Aim for a more detailed walkthrough."
      : "Balance clarity and coverage.";

  const result = {
    topic,
    overview: `${topic} is an important subject. ${paceText} Connect a live TinyFish endpoint to replace this fallback with web-sourced research.`,
    notes: [
      {
        title: "Backend fallback",
        points: [
          "The Telegram command flow is working.",
          `Detected style: ${learningContext.requestedStyle}${learningContext.availableMinutes ? ` with about ${learningContext.availableMinutes} minutes available.` : "."}`,
          "The TinyFish request could not be completed, so this is placeholder content.",
          "This backend now focuses on deep study notes only.",
          "Update src/tinyfish-client.js to match your live TinyFish API schema."
        ]
      }
    ],
    visuals: [
      {
        title: "Fallback mindmap",
        mermaid: [
          "mindmap",
          `  root((${topic}))`,
          "    Core Ideas",
          "      Definitions",
          "      Mechanisms",
          "    Structure",
          "      Main components",
          "      Interactions",
          "    Mastery",
          "      Tradeoffs",
          "      Applications"
        ].join("\n"),
        explanation: "The live TinyFish response did not arrive, so this placeholder mindmap shows the expected study structure for deeper learning."
      }
    ],
    sources: [],
    learningContext,
    nextTopics: []
  };

  if (errorMessage) {
    result.notes[0].points.push(`Debug error: ${errorMessage}`);
  }

  return result;
}

async function parseErrorResponse(response) {
  const text = await response.text();

  try {
    return JSON.stringify(JSON.parse(text));
  } catch {
    return text || `HTTP ${response.status}`;
  }
}

function parseSseChunk(buffer) {
  const events = [];
  let remaining = buffer.replace(/\r\n/g, "\n");
  let separatorIndex = remaining.indexOf("\n\n");

  while (separatorIndex !== -1) {
    const rawEvent = remaining.slice(0, separatorIndex).trim();
    remaining = remaining.slice(separatorIndex + 2);

    if (rawEvent) {
      const dataLines = rawEvent
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n");

      if (dataLines) {
        try {
          events.push(JSON.parse(dataLines));
        } catch {
          events.push({ type: "RAW", data: dataLines });
        }
      }
    }

    separatorIndex = remaining.indexOf("\n\n");
  }

  return {
    events,
    remaining
  };
}

async function readSseResponse(response, options = {}) {
  if (!response.body) {
    throw new Error("TinyFish SSE response did not include a readable stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let lastEvent = null;

  while (true) {
    const { value, done } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseChunk(buffer);
    buffer = parsed.remaining;

    for (const event of parsed.events) {
      lastEvent = event;
      if (typeof options.onEvent === "function") {
        options.onEvent(event);
      }

      if (event.type === "COMPLETE" && event.status === "COMPLETED") {
        return event;
      }

      if (event.status === "FAILED" || event.type === "ERROR") {
        throw new Error(event.error?.message || JSON.stringify(event));
      }
    }
  }

  if (lastEvent?.type === "COMPLETE") {
    return lastEvent;
  }

  throw new Error("TinyFish SSE stream ended before a COMPLETE event was received.");
}

export function createTinyfishClient({
  baseUrl,
  researchPath,
  apiKey,
  authMode = "x-api-key",
  authHeader = "X-API-Key",
  debugErrors = false,
  maxWebsites = 0
}) {
  const endpoint = new URL(researchPath, baseUrl).toString();
  const runCancelBaseUrl = new URL("/v1/runs/", baseUrl).toString();
  const headers = {
    "Accept": "text/event-stream",
    "Content-Type": "application/json",
    ...buildAuthHeaders({
      apiKey,
      authMode,
      authHeader
    })
  };

  return {
    async researchTopic(topic, learningContext = { requestedStyle: "standard", availableMinutes: null }, options = {}) {
      if (topic.trim().toLowerCase() === "testmaterial") {
        return normalizeResearchResponse(topic, buildTestMaterialResearch(learningContext) || TEST_MATERIAL_RESEARCH, learningContext);
      }

      const payload = buildRequestPayload(topic, learningContext, maxWebsites, options.assistantStyle || null);

      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers,
          signal: options.signal,
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          const errorBody = await parseErrorResponse(response);
          throw new Error(`TinyFish request failed with status ${response.status}: ${errorBody}`);
        }

        const event = await readSseResponse(response, {
          onEvent: (sseEvent) => {
            const runId = extractRunId(sseEvent);
            if (runId && typeof options.onRunId === "function") {
              options.onRunId(runId);
            }
            if (typeof options.onEvent === "function") {
              options.onEvent(sseEvent);
            }
          }
        });
        return normalizeResearchResponse(topic, event, learningContext);
      } catch (error) {
        if (error?.name === "AbortError") {
          throw error;
        }
        console.warn(`TinyFish research failed for "${topic}": ${error.message}`);
        return buildFallbackResearch(
          topic,
          learningContext,
          debugErrors ? error.message : ""
        );
      }
    },
    async cancelRun(runId) {
      if (!runId) {
        return null;
      }

      const response = await fetch(`${runCancelBaseUrl}${runId}/cancel`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAuthHeaders({
            apiKey,
            authMode,
            authHeader
          })
        }
      });

      const body = await parseErrorResponse(response);

      if (!response.ok) {
        throw new Error(`TinyFish cancel failed with status ${response.status}: ${body}`);
      }

      try {
        return JSON.parse(body);
      } catch {
        return body;
      }
    }
  };
}
