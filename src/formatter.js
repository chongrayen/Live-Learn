import { getAssistantStyle } from "./assistant-styles.js";

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatLearningContext(learningContext) {
  if (!learningContext) {
    return "";
  }

  const parts = [];

  if (learningContext.requestedStyle && learningContext.requestedStyle !== "standard") {
    parts.push(`style: ${learningContext.requestedStyle}`);
  }

  if (learningContext.availableMinutes !== null && learningContext.availableMinutes !== undefined) {
    parts.push(`time: ${learningContext.availableMinutes} min`);
  }

  if (!parts.length) {
    return "";
  }

  return `Study mode: ${parts.join(", ")}`;
}

function formatLessonLead(research) {
  const style = research?.learningContext?.requestedStyle || "standard";
  const assistantStyle = getAssistantStyle(research?.assistantStyle);
  const prefix = assistantStyle?.introPrefix || "Here is a";

  if (style === "quick") {
    return `${prefix} quick, commute-friendly lesson on ${research.topic}.`;
  }

  if (style === "detailed") {
    return `${prefix} in-depth lesson on ${research.topic}.`;
  }

  return `${prefix} sharp, focused lesson on ${research.topic}.`;
}

function formatNotes(notes) {
  if (!notes.length) {
    return "Notes:\n- No notes were returned.\n";
  }

  return [
    "Notes:",
    ...notes.map((section) => {
      const lines = [`- ${section.title}`];
      for (const point of section.points || []) {
        lines.push(`  - ${point}`);
      }
      return lines.join("\n");
    })
  ].join("\n");
}

function formatVisualSummary(visuals) {
  if (!visuals || !visuals.length) {
    return "Visual study pack:\n- No rendered visuals were returned.";
  }

  return [
    "Visual study pack:",
    ...visuals.map((item) => `- ${item.title || "Visual"} will be sent as PDF and JPEG`)
  ].join("\n");
}

function formatSources(sources) {
  if (!sources.length) {
    return "Sources:\n- No sources available.";
  }

  return [
    "Sources:",
    ...sources.map((source) => `- ${source.title}: ${source.url}`)
  ].join("\n");
}

function formatNextTopics(nextTopics) {
  if (!nextTopics.length) {
    return "";
  }

  return `\n\nNext topics:\n- ${nextTopics.join("\n- ")}`;
}

export function formatResearchMessage(research) {
  const learningContext = formatLearningContext(research.learningContext);
  const noteSections = !research.notes?.length
    ? "<b>Need-to-Know</b>\n• No notes were returned."
    : [
        "<b>Need-to-Know</b>",
        ...research.notes.map((section) => {
          const bullets = (section.points || [])
            .map((point) => `• ${escapeHtml(point)}`)
            .join("\n");
          return `\n\n<b>${escapeHtml(section.title)}</b>\n<i>What matters:</i>\n${bullets}`;
        })
      ].join("");

  const visualSection = !research.visuals?.length
    ? "<b>Visual Shortcut</b>\n• No rendered visuals were returned."
    : [
        "<b>Visual Shortcut</b>",
        ...research.visuals.map((item) => `• ${escapeHtml(item.title || "Visual")} <i>(PDF and JPEG when available)</i>`)
      ].join("\n");

  const sourceSection = !research.sources?.length
    ? "<b>Sources to Trust</b>\n• No sources available."
    : [
        "<b>Sources to Trust</b>",
        ...research.sources.map((source) => `• ${escapeHtml(source.title)}: ${escapeHtml(source.url)}`)
      ].join("\n");

  const nextTopicsSection = !research.nextTopics?.length
    ? ""
    : `<b>Go Next</b>\n${research.nextTopics.map((topic) => `• ${escapeHtml(topic)}`).join("\n")}`;

  return [
    `<i>${escapeHtml(formatLessonLead(research))}</i>`,
    `<b>${escapeHtml(research.topic)}</b>`,
    learningContext ? `<i>${escapeHtml(learningContext)}</i>` : "",
    "",
    `<b>Quick Take</b>\n${escapeHtml(research.overview)}`,
    "",
    noteSections,
    "",
    visualSection,
    "",
    sourceSection,
    nextTopicsSection ? `\n\n${nextTopicsSection}` : ""
  ].filter(Boolean).join("\n\n");
}

export function formatTopicHistoryMessage(record, index, totalCount) {
  const parts = [
    `<b>Saved Topic ${index + 1} of ${totalCount}</b>`,
    "",
    `<b>${escapeHtml(record.topic)}</b>`
  ];

  if (record.session_label || record.last_created_at) {
    const metaParts = [];
    if (record.session_label) {
      metaParts.push(record.session_label);
    }
    if (record.last_created_at) {
      metaParts.push(`last updated: ${record.last_created_at.slice(0, 10)}`);
    }
    if (metaParts.length) {
      parts.push(`<i>Knowledge stack: ${escapeHtml(metaParts.join(", "))}</i>`);
    }
  }

  if (record.requested_style || record.available_minutes !== null) {
    const styleParts = [];
    if (record.requested_style) {
      styleParts.push(`style: ${record.requested_style}`);
    }
    if (record.available_minutes !== null && record.available_minutes !== undefined) {
      styleParts.push(`time: ${record.available_minutes} min`);
    }
    if (styleParts.length) {
      parts.push(`<i>Study mode: ${escapeHtml(styleParts.join(", "))}</i>`);
    }
  }

  if (record.overview) {
    parts.push("");
    parts.push(`<b>Overview</b>\n${escapeHtml(record.overview)}`);
  }

  if (record.study_summary) {
    parts.push("");
    parts.push(`<b>Latest Summary</b>\n${escapeHtml(record.study_summary)}`);
  }

  if (Array.isArray(record.note_outline) && record.note_outline.length) {
    parts.push("");
    parts.push("<b>Outline</b>");
    for (const item of record.note_outline) {
      parts.push(`• ${escapeHtml(item.title)} <i>(${item.point_count} points)</i>`);
    }
  }

  if (Array.isArray(record.next_topics) && record.next_topics.length) {
    parts.push("");
    parts.push(`<b>Next Topics</b>\n${record.next_topics.map((topic) => `• ${escapeHtml(topic)}`).join("\n")}`);
  }

  return parts.join("\n");
}

export function formatTopicListMessage(records) {
  if (!records.length) {
    return "No saved topics yet. Use /learn first, then come back to /topics.";
  }

  const parts = [
    "<b>Your Topics</b>",
    "",
    ...records.map((record, index) => `${index + 1}. <b>${escapeHtml(record.topic)}</b> <i>(${escapeHtml(record.session_label)})</i>`)
  ];

  parts.push("");
  parts.push("<i>Use /recap &lt;topic&gt; to get a quick refresher from your saved material.</i>");

  return parts.join("\n");
}

export function formatRecapMessage(record) {
  const parts = [
    `<b>Quick Recap: ${escapeHtml(record.topic)}</b>`,
    `<i>Knowledge stack: ${escapeHtml(record.session_label)}${record.last_created_at ? `, last updated: ${escapeHtml(record.last_created_at.slice(0, 10))}` : ""}</i>`
  ];

  if (record.overview) {
    parts.push("");
    parts.push(`<b>Overview</b>\n${escapeHtml(record.overview)}`);
  }

  if (record.study_summary) {
    parts.push("");
    parts.push(`<b>Recap Summary</b>\n${escapeHtml(record.study_summary)}`);
  }

  if (Array.isArray(record.note_outline) && record.note_outline.length) {
    parts.push("");
    parts.push("<b>Main Ideas</b>");
    for (const item of record.note_outline.slice(0, 6)) {
      parts.push(`• ${escapeHtml(item.title)}`);
    }
  }

  if (Array.isArray(record.next_topics) && record.next_topics.length) {
    parts.push("");
    parts.push(`<b>Build Next With</b>\n${record.next_topics.map((topic) => `• ${escapeHtml(topic)}`).join("\n")}`);
  }

  return parts.join("\n");
}

export function formatStreakMessage(summary, options = {}) {
  const scopeLine = options.scopeLabel || "";
  const todayTotal = (summary.todayLearnSessions || 0) + (summary.todayQuizCompletions || 0);
  let motivation = "Start a learning streak today.";

  if (summary.todayQuizCompletions >= 3) {
    motivation = `You did ${summary.todayQuizCompletions} quizzes today. Good job.`;
  } else if (summary.todayQuizCompletions > 0 && summary.todayLearnSessions > 0) {
    motivation = `Nice work. You learned and completed quizzes today.`;
  } else if (summary.todayLearnSessions >= 3) {
    motivation = `You completed ${summary.todayLearnSessions} learning sessions today. Strong momentum.`;
  } else if (todayTotal > 0) {
    motivation = `You showed up today. Keep the streak moving.`;
  } else if (summary.currentStreakDays > 0) {
    motivation = "No activity logged yet today. One session keeps the streak alive.";
  }

  const parts = [
    "<b>Learning Streak</b>",
    scopeLine,
    "",
    `<b>Current streak:</b> ${summary.currentStreakDays || 0} day(s)`,
    `<b>Longest streak:</b> ${summary.longestStreakDays || 0} day(s)`,
    `<b>Active days logged:</b> ${summary.totalActiveDays || 0}`,
    "",
    `<b>Today:</b> ${summary.todayLearnSessions || 0} learning session(s), ${summary.todayQuizCompletions || 0} quiz completion(s)`,
    `<b>All time:</b> ${summary.totalLearnSessions || 0} learning session(s), ${summary.totalQuizCompletions || 0} quiz completion(s)`
  ];

  if (summary.lastActiveDate) {
    parts.push(`<b>Last active day:</b> ${escapeHtml(summary.lastActiveDate)}`);
  }

  if (!parts[1]) {
    parts.splice(1, 1);
  }

  parts.push("");
  parts.push(`<i>${escapeHtml(motivation)}</i>`);

  return parts.join("\n");
}
