import { buildGoogleOauthUrl } from "../_shared/googleCalendar.ts";
import { createSignedState, getRequiredEnv, htmlResponse, redirectResponse } from "../_shared/config.ts";

type OAuthState = {
  learner_id: string;
  telegram_chat_id?: string;
  calendar_id: string;
  iat: number;
};

Deno.serve(async (request) => {
  try {
    const url = new URL(request.url);
    const learnerId = url.searchParams.get("learner_id");
    const telegramChatId = url.searchParams.get("telegram_chat_id") || undefined;
    const calendarId = url.searchParams.get("calendar_id") || "primary";

    if (!learnerId) {
      return htmlResponse("<h1>Missing learner_id</h1><p>Pass learner_id in the query string.</p>", 400);
    }

    const signedState = await createSignedState<OAuthState>({
      learner_id: learnerId,
      telegram_chat_id: telegramChatId,
      calendar_id: calendarId,
      iat: Math.floor(Date.now() / 1000),
    });

    const projectUrl = getRequiredEnv("SUPABASE_URL");
    const clientId = getRequiredEnv("GOOGLE_CLIENT_ID");
    const redirectUri = `${projectUrl}/functions/v1/google-calendar-oauth-callback`;

    return redirectResponse(buildGoogleOauthUrl({
      clientId,
      redirectUri,
      state: signedState,
    }));
  } catch (error) {
    return htmlResponse(
      `<h1>Unable to start Google Calendar connect</h1><p>${error instanceof Error ? error.message : String(error)}</p>`,
      500,
    );
  }
});
