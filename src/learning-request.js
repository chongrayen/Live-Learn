const TOPIC_PREFIX_PATTERNS = [
  /^give me a crash course on\s+/i,
  /^give me a quickstart on\s+/i,
  /^give me a quick start on\s+/i,
  /^give me a bite[- ]sized lesson on\s+/i,
  /^give me a microlearning lesson on\s+/i,
  /^teach me indepth about\s+/i,
  /^teach me indepth\s+/i,
  /^teach me in depth about\s+/i,
  /^teach me in depth\s+/i,
  /^teach me a lot about\s+/i,
  /^teach me alot about\s+/i,
  /^teach me about\s+/i,
  /^teach me\s+/i,
  /^give me an indepth lesson on\s+/i,
  /^give me an in depth lesson on\s+/i,
  /^give me a deep lesson on\s+/i,
  /^explain\s+/i,
  /^tell me about\s+/i,
  /^i want to learn a lot about\s+/i,
  /^i want to learn alot about\s+/i,
  /^i want to learn about\s+/i,
  /^i want to learn\s+/i,
  /^help me learn about\s+/i,
  /^help me learn\s+/i,
  /^learn about\s+/i,
  /^study\s+/i
];

export function detectLearningContext(text) {
  const normalized = String(text || "").toLowerCase();
  const context = {
    requestedStyle: "standard",
    availableMinutes: null
  };

  const minuteMatch = normalized.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/);
  if (minuteMatch) {
    context.availableMinutes = Number(minuteMatch[1]);
  }

  const hourMatch = normalized.match(/(\d+)\s*(h|hr|hrs|hour|hours)\b/);
  if (!context.availableMinutes && hourMatch) {
    context.availableMinutes = Number(hourMatch[1]) * 60;
  }

  if (/\b(quick|brief|short|fast|summary|summarize|tl;dr|tldr)\b/.test(normalized)) {
    context.requestedStyle = "quick";
  }

  if (/\b(quickstart|quick start|crash course|bite[- ]sized|microlearning|primer|overview|skim)\b/.test(normalized)) {
    context.requestedStyle = "quick";
  }

  if (/\b(deep dive|detailed|in depth|indepth|thorough|comprehensive|a lot|alot|long lesson|deep lesson|intense|rigorous|masterclass|advanced)\b/.test(normalized)) {
    context.requestedStyle = "detailed";
  }

  if (context.availableMinutes !== null) {
    if (context.availableMinutes <= 5) {
      context.requestedStyle = "quick";
    } else if (context.availableMinutes <= 10 && context.requestedStyle === "standard") {
      context.requestedStyle = "quick";
    } else if (context.availableMinutes >= 20 && context.requestedStyle === "standard") {
      context.requestedStyle = "detailed";
    }
  }

  return context;
}

export function stripTopicPrefixes(text) {
  let topic = String(text || "").trim();

  for (const pattern of TOPIC_PREFIX_PATTERNS) {
    topic = topic.replace(pattern, "");
  }

  return topic
    .replace(/^@\w+\b/gi, "")
    .replace(/\bi have \d+\s*(m|min|mins|minute|minutes)\b/gi, "")
    .replace(/\bi have \d+\s*(h|hr|hrs|hour|hours)\b/gi, "")
    .replace(/\bto learn about\b/gi, "")
    .replace(/\bto learn\b/gi, "")
    .replace(/\bi need (a )?(quick|brief|short|fast|quickstart|quick start|crash course|bite[- ]sized|microlearning)\b/gi, "")
    .replace(/\b(indepth|in depth|deep dive|detailed|thorough|comprehensive|a lot|alot|intense|rigorous)\b/gi, "")
    .replace(/\b(primer|overview|skim|masterclass|advanced)\b/gi, "")
    .replace(/\b(can you|could you|please)\b/gi, "")
    .replace(/\bfor me\b/gi, "")
    .replace(/\s+/g, " ")
    .replace(/^[,.:;\- ]+|[,.:;\- ]+$/g, "")
    .trim();
}

export function parseLearningRequest(text, command = "/learn") {
  const trimmed = String(text || "").trim();

  if (!trimmed) {
    return { topic: "", learningContext: detectLearningContext(trimmed) };
  }

  let body = trimmed;

  if (trimmed.startsWith(command)) {
    body = trimmed.slice(command.length).trim();
    body = body.replace(/^@\w+\b/, "").trim();
  } else if (trimmed.startsWith("/")) {
    return { topic: "", learningContext: detectLearningContext(trimmed) };
  }

  return {
    topic: stripTopicPrefixes(body),
    learningContext: detectLearningContext(trimmed)
  };
}
