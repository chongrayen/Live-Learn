function truncate(text, maxLength) {
  if (!text) {
    return "";
  }

  if (text.length <= maxLength) {
    return text;
  }

  return `${text.slice(0, maxLength - 3).trim()}...`;
}

function collectKeyPoints(notes, limit = 8) {
  const points = [];

  for (const section of notes || []) {
    for (const point of section.points || []) {
      if (typeof point === "string" && point.trim()) {
        points.push(point.trim());
      }

      if (points.length >= limit) {
        return points;
      }
    }
  }

  return points;
}

function buildStudySummary({ topic, research }) {
  const keyPoints = collectKeyPoints(research.notes, 5);
  const summaryParts = [];

  if (research.overview) {
    summaryParts.push(truncate(research.overview, 500));
  }

  if (keyPoints.length) {
    summaryParts.push(`Key ideas: ${keyPoints.join(" | ")}`);
  }

  if (!summaryParts.length) {
    return `Study summary for ${topic} is not available yet.`;
  }

  return summaryParts.join("\n");
}

function buildNoteOutline(notes) {
  return (notes || []).map((section) => ({
    title: section.title || "Untitled section",
    point_count: Array.isArray(section.points) ? section.points.length : 0
  }));
}

function buildDeeperAspectSeeds(research) {
  const sectionTitles = (research.notes || [])
    .map((section) => section.title)
    .filter(Boolean);

  const nextTopics = Array.isArray(research.nextTopics) ? research.nextTopics : [];

  return [...new Set([...nextTopics, ...sectionTitles])].slice(0, 10);
}

function buildPostQuizGoal({
  topic,
  originalRequestText,
  learningContext,
  research,
  deeperAspectSeeds
}) {
  const requestedStyle = learningContext?.requestedStyle || "standard";
  const availableMinutes = learningContext?.availableMinutes;
  const timeHint = availableMinutes ? `Target a study plan for about ${availableMinutes} minutes.` : "";
  const summary = buildStudySummary({ topic, research });

  return [
    `Continue researching "${topic}" after a quiz session.`,
    `Original learner request: "${originalRequestText || topic}".`,
    `Current study mode: ${requestedStyle}.`,
    timeHint,
    `Existing study summary: ${summary}`,
    deeperAspectSeeds.length
      ? `Candidate deeper aspects to expand: ${deeperAspectSeeds.join(", ")}.`
      : "",
    "You will also receive quiz performance data describing strong points, weak points, misconceptions, and missed subtopics.",
    "Use that performance data to deepen weak areas, connect them back to the main topic, and preserve only a brief recap of strong areas.",
    "Return strict JSON with this exact shape:",
    "{\"topic\":\"string\",\"weak_point_focus\":[\"string\"],\"strong_point_recap\":[\"string\"],\"deeper_notes\":[{\"title\":\"string\",\"points\":[\"string\"]}],\"diagrams\":[{\"title\":\"string\",\"diagram\":\"string\",\"explanation\":\"string\"}],\"recommended_followups\":[\"string\"],\"sources\":[{\"title\":\"string\",\"url\":\"string\"}]}"
  ].filter(Boolean).join(" ");
}

export function buildResearchArtifacts({
  topic,
  originalRequestText,
  learningContext,
  research
}) {
  const deeperAspectSeeds = buildDeeperAspectSeeds(research);
  const studySummary = buildStudySummary({ topic, research });
  const noteOutline = buildNoteOutline(research.notes || []);

  return {
    studySummary,
    noteOutline,
    deeperAspectSeeds,
    postQuizTinyfishPayload: {
      url: `https://duckduckgo.com/?q=${encodeURIComponent(topic)}`,
      goal: buildPostQuizGoal({
        topic,
        originalRequestText,
        learningContext,
        research,
        deeperAspectSeeds
      }),
      browser_profile: "stealth",
      api_integration: "telegram-bot-post-quiz"
    }
  };
}
