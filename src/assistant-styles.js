export const ASSISTANT_STYLES = [
  {
    id: "strict_teacher",
    label: "Strict Teacher",
    shortLabel: "Strict",
    tagline: "Direct, structured, and no-nonsense.",
    introPrefix: "Here is a disciplined",
    toneInstruction: "Use a strict-teacher tone: direct, structured, precise, high standards, low fluff, clear corrections, and strong emphasis on discipline and mastery.",
    recapTone: "Expect crisp structure, firm guidance, and high standards."
  },
  {
    id: "calm_coach",
    label: "Calm Coach",
    shortLabel: "Coach",
    tagline: "Supportive, steady, and motivating.",
    introPrefix: "Here is a coached",
    toneInstruction: "Use a calm coaching tone: supportive, focused, encouraging, clear, and motivating without being overly casual.",
    recapTone: "Expect steady guidance, encouragement, and clear next steps."
  },
  {
    id: "casual_buddy",
    label: "Casual Buddy",
    shortLabel: "Buddy",
    tagline: "Friendly, conversational, and easygoing.",
    introPrefix: "Here is a friendly",
    toneInstruction: "Use a casual buddy tone: conversational, approachable, lightly playful, easy to follow, but still informative and accurate.",
    recapTone: "Expect a lighter, more conversational explanation."
  },
  {
    id: "storyteller",
    label: "Storyteller",
    shortLabel: "Story",
    tagline: "Vivid, analogy-rich, and memorable.",
    introPrefix: "Here is a story-driven",
    toneInstruction: "Use a storyteller tone: vivid, memorable, analogy-rich, and engaging, while still keeping the material accurate and well structured.",
    recapTone: "Expect more imagery, analogies, and memorable framing."
  },
  {
    id: "cowboy",
    label: "Cowboy",
    shortLabel: "Cowboy",
    tagline: "Bold, punchy, and frontier-flavored.",
    introPrefix: "Here is a bold",
    toneInstruction: "Use a playful cowboy tone: bold, punchy, frontier-flavored, confident, and energetic, but keep the academic content understandable and useful.",
    recapTone: "Expect a punchier voice with a playful frontier edge."
  }
];

export const DEFAULT_ASSISTANT_STYLE_ID = "calm_coach";

export function getAssistantStyle(styleId) {
  return ASSISTANT_STYLES.find((style) => style.id === styleId)
    || ASSISTANT_STYLES.find((style) => style.id === DEFAULT_ASSISTANT_STYLE_ID)
    || ASSISTANT_STYLES[0];
}
