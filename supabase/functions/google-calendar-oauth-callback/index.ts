import { createSupabaseAdmin, getRequiredEnv, htmlResponse, readSignedState } from "../_shared/config.ts";
import { exchangeCodeForTokens, fetchPrimaryCalendar } from "../_shared/googleCalendar.ts";

type OAuthState = {
  learner_id: string;
  telegram_chat_id?: string;
  calendar_id: string;
  iat: number;
};

function successHtml(learnerId: string, telegramChatId?: string) {
  const telegramLine = telegramChatId
    ? `<p>Telegram chat linked: <strong>${telegramChatId}</strong></p>`
    : "";

  return `
    <html>
      <body style="font-family: Arial, sans-serif; max-width: 640px; margin: 40px auto; line-height: 1.5;">
        <h1>Google Calendar connected</h1>
        <p>Live&Learn can now scan for free study slots for <strong>${learnerId}</strong>.</p>
        ${telegramLine}
        <p>You can close this window.</p>
      </body>
    </html>
  `;
}

Deno.serve(async (request) => {
  try {
    const url = new URL(request.url);
    const error = url.searchParams.get("error");
    if (error) {
      return htmlResponse(`<h1>Google authorization failed</h1><p>${error}</p>`, 400);
    }

    const state = await readSignedState<OAuthState>(url.searchParams.get("state") || "");
    const code = url.searchParams.get("code");
    if (!code) {
      return htmlResponse("<h1>Missing authorization code</h1>", 400);
    }

    const projectUrl = getRequiredEnv("SUPABASE_URL");
    const clientId = getRequiredEnv("GOOGLE_CLIENT_ID");
    const clientSecret = getRequiredEnv("GOOGLE_CLIENT_SECRET");
    const redirectUri = `${projectUrl}/functions/v1/google-calendar-oauth-callback`;

    const tokens = await exchangeCodeForTokens({
      clientId,
      clientSecret,
      redirectUri,
      code,
    });

    const accessToken = tokens.access_token as string | undefined;
    const refreshToken = tokens.refresh_token as string | undefined;
    if (!accessToken) {
      throw new Error("Google did not return an access token.");
    }

    const admin = createSupabaseAdmin();
    const { data: existingConnection, error: existingError } = await admin
      .from("google_calendar_connections")
      .select("*")
      .eq("learner_id", state.learner_id)
      .maybeSingle();

    if (existingError) {
      throw new Error(`Unable to load existing calendar connection: ${existingError.message}`);
    }

    const preservedRefreshToken = refreshToken || existingConnection?.refresh_token;
    if (!preservedRefreshToken) {
      throw new Error("Google did not return a refresh token. Reconnect with prompt=consent.");
    }

    const primaryCalendar = await fetchPrimaryCalendar(accessToken);
    const expiresAt = typeof tokens.expires_in === "number"
      ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      : null;
    const tokenScope = typeof tokens.scope === "string" ? tokens.scope.split(/\s+/).filter(Boolean) : [];

    const defaults = {
      min_slot_minutes: Number(Deno.env.get("CALENDAR_MIN_SLOT_MINUTES") || 30),
      lookahead_minutes: Number(Deno.env.get("CALENDAR_LOOKAHEAD_MINUTES") || 10),
      session_minutes: Number(Deno.env.get("CALENDAR_SESSION_MINUTES") || 30),
      quiet_hours_start: Number(Deno.env.get("CALENDAR_QUIET_HOURS_START") || 8),
      quiet_hours_end: Number(Deno.env.get("CALENDAR_QUIET_HOURS_END") || 21),
      event_title: Deno.env.get("CALENDAR_EVENT_TITLE") || "Live&Learn review",
      event_description: Deno.env.get("CALENDAR_EVENT_DESCRIPTION") || "Time to refresh key knowledge with Live&Learn.",
    };

    const row = {
      learner_id: state.learner_id,
      telegram_chat_id: state.telegram_chat_id || existingConnection?.telegram_chat_id || null,
      google_calendar_id: state.calendar_id || existingConnection?.google_calendar_id || "primary",
      calendar_timezone: primaryCalendar.timeZone || existingConnection?.calendar_timezone || "UTC",
      refresh_token: preservedRefreshToken,
      access_token: accessToken,
      access_token_expires_at: expiresAt,
      token_scope: tokenScope.length > 0 ? tokenScope : existingConnection?.token_scope || [],
      reminders_enabled: existingConnection?.reminders_enabled ?? true,
      create_events: existingConnection?.create_events ?? true,
      min_slot_minutes: existingConnection?.min_slot_minutes ?? defaults.min_slot_minutes,
      lookahead_minutes: existingConnection?.lookahead_minutes ?? defaults.lookahead_minutes,
      session_minutes: existingConnection?.session_minutes ?? defaults.session_minutes,
      quiet_hours_start: existingConnection?.quiet_hours_start ?? defaults.quiet_hours_start,
      quiet_hours_end: existingConnection?.quiet_hours_end ?? defaults.quiet_hours_end,
      event_title: existingConnection?.event_title ?? defaults.event_title,
      event_description: existingConnection?.event_description ?? defaults.event_description,
      connected_at: new Date().toISOString(),
      disabled_at: null,
      updated_at: new Date().toISOString(),
      metadata: {
        ...(existingConnection?.metadata || {}),
        calendar_summary: primaryCalendar.summary,
      },
    };

    const { error: upsertError } = await admin.from("google_calendar_connections").upsert(row, {
      onConflict: "learner_id",
    });

    if (upsertError) {
      throw new Error(`Unable to save calendar connection: ${upsertError.message}`);
    }

    return htmlResponse(successHtml(state.learner_id, state.telegram_chat_id));
  } catch (error) {
    return htmlResponse(
      `<h1>Google Calendar connection failed</h1><p>${error instanceof Error ? error.message : String(error)}</p>`,
      500,
    );
  }
});
