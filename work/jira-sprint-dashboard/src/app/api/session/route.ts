import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { getDashboardSession } from "@/lib/session";

export async function GET() {
  try {
    const session = await getDashboardSession();
    return NextResponse.json(
      {
        authenticated: Boolean(session.accessToken),
        oauthConfigured: Boolean(
          process.env.ATLASSIAN_CLIENT_ID &&
            process.env.ATLASSIAN_CLIENT_SECRET &&
            process.env.ATLASSIAN_REDIRECT_URI &&
            process.env.SESSION_PASSWORD &&
            process.env.SESSION_PASSWORD.length >= 32,
        ),
        cloudId: session.cloudId ?? null,
        siteUrl: session.siteUrl ?? null,
        boardId: session.boardId ?? null,
        storyPointFieldId: session.storyPointFieldId ?? null,
        blockedFieldId: session.blockedFieldId ?? null,
        blockedValue: session.blockedValue ?? null,
        staleAfterBusinessDays: session.staleAfterBusinessDays ?? 3,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
