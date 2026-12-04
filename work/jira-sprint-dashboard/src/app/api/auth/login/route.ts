import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/errors";
import { getOAuthConfiguration, getDashboardSession } from "@/lib/session";

export async function GET() {
  try {
    const config = getOAuthConfiguration();
    const session = await getDashboardSession();
    const state = randomBytes(32).toString("base64url");
    session.oauthState = state;
    session.oauthStateIssuedAt = Date.now();
    await session.save();

    const authorizeUrl = new URL("https://auth.atlassian.com/authorize");
    authorizeUrl.searchParams.set("audience", "api.atlassian.com");
    authorizeUrl.searchParams.set("client_id", config.clientId);
    authorizeUrl.searchParams.set(
      "scope",
      process.env.ATLASSIAN_SCOPES ??
        "read:jira-work read:jira-user read:project:jira read:board-scope:jira-software read:sprint:jira-software read:issue-details:jira offline_access",
    );
    authorizeUrl.searchParams.set("redirect_uri", config.redirectUri);
    authorizeUrl.searchParams.set("state", state);
    authorizeUrl.searchParams.set("response_type", "code");
    authorizeUrl.searchParams.set("prompt", "consent");

    return NextResponse.redirect(authorizeUrl);
  } catch (error) {
    return errorResponse(error);
  }
}
