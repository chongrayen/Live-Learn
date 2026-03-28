import { createSupabaseAdmin, getRequiredEnv, jsonResponse } from "../_shared/config.ts";
import { createCalendarEvent, fetchFreeBusy, refreshGoogleAccessToken } from "../_shared/googleCalendar.ts";
import { sendTelegramMessage } from "../_shared/telegram.ts";

type CalendarConnection = {
  id: string;
  learner_id: string;
  telegram_chat_id: string | null;
  google_calendar_id: string;
  calendar_timezone: string | null;
  refresh_token: string;
  reminders_enabled: boolean;
  create_events: boolean;
  min_slot_minutes: number;
  lookahead_minutes: number;
  session_minutes: number;
  quiet_hours_start: number;
  quiet_hours_end: number;
  event_title: string;
  event_description: string;
};

type BusyWindow = {
  start: Date;
  end: Date;
};

type CandidateSlot = {
  freeWindowStart: Date;
  freeWindowEnd: Date;
  scheduledStart: Date;
  scheduledEnd: Date;
};

const DEFAULT_SCAN_HORIZON_MINUTES = Number(Deno.env.get("CALENDAR_SCAN_HORIZON_MINUTES") || 120);

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function diffMinutes(start: Date, end: Date) {
  return Math.floor((end.getTime() - start.getTime()) / 60_000);
}

function toHourInTimeZone(date: Date, timeZone: string) {
  return Number(new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    hour12: false,
    timeZone,
  }).format(date));
}

function isAllowedTime(date: Date, timeZone: string, startHour: number, endHour: number) {
  if (startHour === endHour) {
    return true;
  }

  const hour = toHourInTimeZone(date, timeZone);
  if (startHour < endHour) {
    return hour >= startHour && hour < endHour;
  }

  return hour >= startHour || hour < endHour;
}

function mergeBusyWindows(busyWindows: Array<{ start: string; end: string }>) {
  const sorted = busyWindows
    .map((window) => ({
      start: new Date(window.start),
      end: new Date(window.end),
    }))
    .filter((window) => !Number.isNaN(window.start.getTime()) && !Number.isNaN(window.end.getTime()))
    .sort((left, right) => left.start.getTime() - right.start.getTime());

  const merged: BusyWindow[] = [];
  for (const window of sorted) {
    const last = merged.at(-1);
    if (!last || window.start.getTime() > last.end.getTime()) {
      merged.push(window);
      continue;
    }

    if (window.end.getTime() > last.end.getTime()) {
      last.end = window.end;
    }
  }

  return merged;
}

function buildFreeWindows({
  busyWindows,
  rangeStart,
  rangeEnd,
}: {
  busyWindows: Array<{ start: string; end: string }>;
  rangeStart: Date;
  rangeEnd: Date;
}) {
  const mergedBusy = mergeBusyWindows(busyWindows);
  const freeWindows: BusyWindow[] = [];
  let cursor = rangeStart;

  for (const busy of mergedBusy) {
    if (busy.end.getTime() <= cursor.getTime()) {
      continue;
    }

    if (busy.start.getTime() > cursor.getTime()) {
      freeWindows.push({
        start: cursor,
        end: busy.start,
      });
    }

    cursor = busy.end.getTime() > cursor.getTime() ? busy.end : cursor;
    if (cursor.getTime() >= rangeEnd.getTime()) {
      break;
    }
  }

  if (cursor.getTime() < rangeEnd.getTime()) {
    freeWindows.push({
      start: cursor,
      end: rangeEnd,
    });
  }

  return freeWindows;
}

function findCandidateSlot({
  freeWindows,
  now,
  timeZone,
  minSlotMinutes,
  lookaheadMinutes,
  sessionMinutes,
  quietHoursStart,
  quietHoursEnd,
}: {
  freeWindows: BusyWindow[];
  now: Date;
  timeZone: string;
  minSlotMinutes: number;
  lookaheadMinutes: number;
  sessionMinutes: number;
  quietHoursStart: number;
  quietHoursEnd: number;
}) {
  const lookaheadBoundary = addMinutes(now, lookaheadMinutes);

  for (const window of freeWindows) {
    if (window.start.getTime() > lookaheadBoundary.getTime()) {
      continue;
    }

    const scheduledStart = window.start.getTime() < now.getTime() ? now : window.start;
    if (!isAllowedTime(scheduledStart, timeZone, quietHoursStart, quietHoursEnd)) {
      continue;
    }

    const availableMinutes = diffMinutes(scheduledStart, window.end);
    if (availableMinutes < minSlotMinutes) {
      continue;
    }

    return {
      freeWindowStart: window.start,
      freeWindowEnd: window.end,
      scheduledStart,
      scheduledEnd: addMinutes(scheduledStart, Math.min(sessionMinutes, availableMinutes)),
    } satisfies CandidateSlot;
  }

  return null;
}

function formatRange(start: Date, end: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  });

  return `${formatter.format(start)} to ${formatter.format(end)}`;
}

function formatTelegramText(slot: CandidateSlot, timeZone: string, eventLink?: string | null) {
  const lines = [
    "You have a free slot for Live&Learn.",
    "",
    `Suggested study window: ${formatRange(slot.scheduledStart, slot.scheduledEnd, timeZone)}`,
    "It is review time. Use /quiz to start a quick round now.",
  ];

  if (eventLink) {
    lines.push("", `Calendar event created: ${eventLink}`);
  }

  return lines.join("\n");
}

async function updateConnectionScanState(
  admin: ReturnType<typeof createSupabaseAdmin>,
  connectionId: string,
  status: string,
  errorText: string | null = null,
) {
  await admin
    .from("google_calendar_connections")
    .update({
      updated_at: new Date().toISOString(),
      last_scanned_at: new Date().toISOString(),
      last_scan_status: status,
      last_scan_error: errorText,
    })
    .eq("id", connectionId);
}

async function processConnection(
  admin: ReturnType<typeof createSupabaseAdmin>,
  connection: CalendarConnection,
  dryRun: boolean,
) {
  const now = new Date();
  const horizonMinutes = Math.max(DEFAULT_SCAN_HORIZON_MINUTES, connection.lookahead_minutes + connection.min_slot_minutes);
  const rangeEnd = addMinutes(now, horizonMinutes);
  const timeZone = connection.calendar_timezone || "UTC";

  const token = await refreshGoogleAccessToken({
    clientId: getRequiredEnv("GOOGLE_CLIENT_ID"),
    clientSecret: getRequiredEnv("GOOGLE_CLIENT_SECRET"),
    refreshToken: connection.refresh_token,
  });

  const accessToken = token.access_token as string | undefined;
  if (!accessToken) {
    throw new Error("Google refresh flow returned no access token.");
  }

  const busyWindows = await fetchFreeBusy({
    accessToken,
    calendarId: connection.google_calendar_id || "primary",
    timeMin: now.toISOString(),
    timeMax: rangeEnd.toISOString(),
    timeZone,
  });

  const freeWindows = buildFreeWindows({
    busyWindows,
    rangeStart: now,
    rangeEnd,
  });

  const slot = findCandidateSlot({
    freeWindows,
    now,
    timeZone,
    minSlotMinutes: connection.min_slot_minutes,
    lookaheadMinutes: connection.lookahead_minutes,
    sessionMinutes: connection.session_minutes,
    quietHoursStart: connection.quiet_hours_start,
    quietHoursEnd: connection.quiet_hours_end,
  });

  if (!slot) {
    await updateConnectionScanState(admin, connection.id, "no_slot");
    return {
      outcome: "no_slot",
      learnerId: connection.learner_id,
    };
  }

  const slotStartIso = slot.freeWindowStart.toISOString();
  const slotEndIso = slot.freeWindowEnd.toISOString();
  const { data: existingNudge, error: existingError } = await admin
    .from("study_slot_nudges")
    .select("id")
    .eq("learner_id", connection.learner_id)
    .eq("notification_kind", "review")
    .eq("slot_start_at", slotStartIso)
    .eq("slot_end_at", slotEndIso)
    .maybeSingle();

  if (existingError) {
    throw new Error(`Unable to read nudge history: ${existingError.message}`);
  }

  if (existingNudge) {
    await updateConnectionScanState(admin, connection.id, "duplicate_slot");
    return {
      outcome: "duplicate_slot",
      learnerId: connection.learner_id,
      slotStartIso,
      slotEndIso,
    };
  }

  if (dryRun) {
    await updateConnectionScanState(admin, connection.id, "dry_run_slot");
    return {
      outcome: "dry_run_slot",
      learnerId: connection.learner_id,
      slotStartIso,
      slotEndIso,
      scheduledStartIso: slot.scheduledStart.toISOString(),
      scheduledEndIso: slot.scheduledEnd.toISOString(),
    };
  }

  let calendarEventId: string | null = null;
  let calendarEventLink: string | null = null;
  let calendarEventCreated = false;
  let telegramSent = false;
  const errors: string[] = [];
  const canSendTelegram = Boolean(connection.reminders_enabled && connection.telegram_chat_id);
  const canCreateEvent = Boolean(connection.create_events);

  if (canCreateEvent) {
    try {
      const event = await createCalendarEvent({
        accessToken,
        calendarId: connection.google_calendar_id || "primary",
        title: connection.event_title || "Live&Learn review",
        description: connection.event_description || "Time to refresh key knowledge with Live&Learn.",
        startIso: slot.scheduledStart.toISOString(),
        endIso: slot.scheduledEnd.toISOString(),
        timeZone,
      });

      calendarEventId = event.id || null;
      calendarEventLink = event.htmlLink || null;
      calendarEventCreated = Boolean(calendarEventId);
    } catch (error) {
      errors.push(`Calendar event creation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const telegramBotKey = Deno.env.get("TELEGRAM_BOT_KEY");
  const messageText = formatTelegramText(slot, timeZone, calendarEventLink);

  if (canSendTelegram) {
    if (!telegramBotKey) {
      errors.push("TELEGRAM_BOT_KEY is missing for Telegram delivery.");
    } else {
      try {
        await sendTelegramMessage({
          botToken: telegramBotKey,
          chatId: connection.telegram_chat_id,
          text: messageText,
        });
        telegramSent = true;
      } catch (error) {
        errors.push(`Telegram delivery failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }

  const delivered = telegramSent || calendarEventCreated;
  const status = errors.length === 0
    ? (delivered ? "sent" : "skipped")
    : (delivered ? "partial" : "failed");

  const { error: insertError } = await admin.from("study_slot_nudges").insert({
    learner_id: connection.learner_id,
    telegram_chat_id: connection.telegram_chat_id,
    google_calendar_id: connection.google_calendar_id || "primary",
    notification_kind: "review",
    slot_start_at: slotStartIso,
    slot_end_at: slotEndIso,
    scheduled_start_at: slot.scheduledStart.toISOString(),
    scheduled_end_at: slot.scheduledEnd.toISOString(),
    status,
    telegram_sent: telegramSent,
    calendar_event_created: calendarEventCreated,
    calendar_event_id: calendarEventId,
    calendar_event_link: calendarEventLink,
    message_text: messageText,
    error_text: errors.length > 0 ? errors.join(" | ") : null,
    metadata: {
      time_zone: timeZone,
    },
  });

  if (insertError) {
    throw new Error(`Unable to persist nudge record: ${insertError.message}`);
  }

  await updateConnectionScanState(
    admin,
    connection.id,
    status,
    errors.length > 0 ? errors.join(" | ") : null,
  );

  return {
    outcome: status,
    learnerId: connection.learner_id,
    slotStartIso,
    slotEndIso,
    scheduledStartIso: slot.scheduledStart.toISOString(),
    scheduledEndIso: slot.scheduledEnd.toISOString(),
    telegramSent,
    calendarEventCreated,
  };
}

Deno.serve(async (request) => {
  try {
    if (request.headers.get("Authorization") !== `Bearer ${getRequiredEnv("CRON_SECRET")}`) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    const url = new URL(request.url);
    const dryRun = url.searchParams.get("dry_run") === "1";
    const admin = createSupabaseAdmin();

    const { data: rows, error } = await admin
      .from("google_calendar_connections")
      .select("*")
      .is("disabled_at", null);

    if (error) {
      throw new Error(`Unable to load calendar connections: ${error.message}`);
    }

    const connections = (rows || []).filter((row) => row.reminders_enabled || row.create_events) as CalendarConnection[];
    const results = [];

    for (const connection of connections) {
      try {
        results.push(await processConnection(admin, connection, dryRun));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await updateConnectionScanState(admin, connection.id, "scan_failed", message);
        results.push({
          outcome: "scan_failed",
          learnerId: connection.learner_id,
          error: message,
        });
      }
    }

    return jsonResponse({
      dryRun,
      processed: connections.length,
      results,
    });
  } catch (error) {
    return jsonResponse(
      {
        error: error instanceof Error ? error.message : String(error),
      },
      500,
    );
  }
});
