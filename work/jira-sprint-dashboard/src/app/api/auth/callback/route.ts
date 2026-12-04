import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { AppError, errorResponse } from "@/lib/errors";
import { exchangeAuthorizationCode } from "@/lib/oauth";
import { getDashboardSession, getOAuthConfiguration } from "@/lib/session";

function isEqualState(expected: string | undefined, issuedAt: number | undefined, received: string | null) {
  if (!expected || !received) return false;
  if (!issuedAt || Date.now() - issuedAt > 10 * 60 * 1000) return false;
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  return (
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
}

function redirectWithError(origin: string, code: string) {
  const url = new URL("/", origin);
  url.searchParams.set("authError", code);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  let origin: string;
  try {
    origin = new URL(getOAuthConfiguration().redirectUri).origin;
  } catch (error) {
    return errorResponse(error);
  }

  const session = await getDashboardSession();
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const state = params.get("state");

  if (!isEqualState(session.oauthState, session.oauthStateIssuedAt, state)) {
    session.oauthState = undefined;
    session.oauthStateIssuedAt = undefined;
    await session.save();
    return redirectWithError(origin, "invalid_oauth_state");
  }

  if (params.has("error")) {
    session.oauthState = undefined;
    session.oauthStateIssuedAt = undefined;
    await session.save();
    return redirectWithError(origin, "access_denied");
  }

  if (!code) {
    session.oauthState = undefined;
    session.oauthStateIssuedAt = undefined;
    await session.save();
    return redirectWithError(origin, "oauth_callback_failed");
  }

  try {
    await exchangeAuthorizationCode(code, session);
    session.oauthState = undefined;
    session.oauthStateIssuedAt = undefined;
    await session.save();
    return NextResponse.redirect(new URL("/", origin));
  } catch (error) {
    session.oauthState = undefined;
    session.oauthStateIssuedAt = undefined;
    await session.save();
    if (error instanceof AppError) {
      return redirectWithError(origin, error.code);
    }

    console.error("Unexpected Jira OAuth callback error:", error);
    return redirectWithError(origin, "oauth_callback_failed");
  }
}
