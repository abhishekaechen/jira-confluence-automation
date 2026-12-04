import "server-only";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";
import { AppError } from "@/lib/errors";
import type { DashboardSessionData } from "@/lib/types";

const COOKIE_NAME = "jira_sprint_dashboard";

function getSessionOptions(): SessionOptions {
  const password = process.env.SESSION_PASSWORD;
  if (!password || password.length < 32) {
    throw new AppError(
      "Set SESSION_PASSWORD to a random value of at least 32 characters.",
      503,
      "configuration_error",
    );
  }

  return {
    cookieName: COOKIE_NAME,
    password,
    ttl: 60 * 60 * 24 * 14,
    cookieOptions: {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    },
  };
}

export async function getDashboardSession() {
  return getIronSession<DashboardSessionData>(await cookies(), getSessionOptions());
}

export function getOAuthConfiguration() {
  const clientId = process.env.ATLASSIAN_CLIENT_ID;
  const clientSecret = process.env.ATLASSIAN_CLIENT_SECRET;
  const redirectUri = process.env.ATLASSIAN_REDIRECT_URI;

  if (!clientId || !clientSecret || !redirectUri) {
    throw new AppError(
      "Jira OAuth is not configured. Set the Atlassian client ID, client secret, and callback URL.",
      503,
      "oauth_not_configured",
    );
  }

  let callback: URL;
  try {
    callback = new URL(redirectUri);
  } catch {
    throw new AppError("ATLASSIAN_REDIRECT_URI must be a valid URL.", 503, "configuration_error");
  }

  if (process.env.NODE_ENV === "production" && callback.protocol !== "https:") {
    throw new AppError("The production Jira OAuth callback must use HTTPS.", 503, "configuration_error");
  }

  return { clientId, clientSecret, redirectUri: callback.toString() };
}
