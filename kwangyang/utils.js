export const EXIT_WORDS = new Set(["quit", "exit", "q"]);

export function wrapBlock(text, indent = 0) {
  const width = 96;
  const prefix = " ".repeat(indent);
  const words = String(text ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    return prefix;
  }

  const lines = [];
  let current = prefix;

  for (const word of words) {
    const candidate = current.trim().length === 0 ? `${prefix}${word}` : `${current} ${word}`;
    if (candidate.length <= width) {
      current = candidate;
      continue;
    }
    lines.push(current);
    current = `${prefix}${word}`;
  }

  lines.push(current);
  return lines.join("\n");
}

export function dedupePreserveOrder(values) {
  const seen = new Set();
  const result = [];

  for (const value of values) {
    const normalized = String(value ?? "").trim();
    if (!normalized || seen.has(normalized)) {
      continue;
    }
    seen.add(normalized);
    result.push(normalized);
  }

  return result;
}

export function safeJsonParse(raw) {
  if (typeof raw === "object" && raw !== null) {
    return raw;
  }

  const text = String(raw ?? "").trim();
  if (!text) {
    throw new Error("Expected JSON output but received an empty response.");
  }

  try {
    return JSON.parse(text);
  } catch {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    throw new Error(`Could not parse JSON response: ${text.slice(0, 400)}`);
  }
}

export function normalizeNotes(rawNotes) {
  if (Array.isArray(rawNotes)) {
    return dedupePreserveOrder(rawNotes.map((note) => String(note ?? "").trim()));
  }

  if (typeof rawNotes === "string" && rawNotes.trim()) {
    return [rawNotes.trim()];
  }

  return [];
}

export function normalizeOptionalText(value) {
  if (value === null || value === undefined) {
    return null;
  }

  const normalized = String(value).trim();
  return normalized || null;
}
