import "server-only";
import { AppError } from "@/lib/errors";
import { getOAuthConfiguration } from "@/lib/session";
import type { DashboardSession, JiraSite } from "@/lib/types";

const TOKEN_URL = "https://auth.atlassian.com/oauth/token";
const RESOURCES_URL = "https://api.atlassian.com/oauth/token/accessible-resources";

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

export async function exchangeAuthorizationCode(code: string, session: DashboardSession) {
  const config = getOAuthConfiguration();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      redirect_uri: config.redirectUri,
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as TokenResponse | null;
  if (!response.ok || !payload?.access_token || !payload.expires_in) {
    throw new AppError(
      "Jira OAuth could not exchange the authorization code. Check the Atlassian app and callback URL.",
      502,
      "oauth_exchange_failed",
    );
  }

  session.accessToken = payload.access_token;
  session.refreshToken = payload.refresh_token;
  session.expiresAt = Date.now() + payload.expires_in * 1000;
  session.cloudId = undefined;
  session.siteUrl = undefined;
  session.accountId = undefined;
  session.boardId = undefined;
  session.storyPointFieldId = undefined;
  session.blockedFieldId = undefined;
  session.blockedValue = undefined;
}

export async function refreshAccessToken(session: DashboardSession) {
  if (!session.refreshToken) {
    throw new AppError("Your Jira session expired. Connect to Jira again.", 401, "reauth_required");
  }

  const config = getOAuthConfiguration();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: config.clientId,
      client_secret: config.clientSecret,
      refresh_token: session.refreshToken,
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as TokenResponse | null;
  if (!response.ok || !payload?.access_token || !payload.expires_in) {
    throw new AppError("Your Jira session expired. Connect to Jira again.", 401, "reauth_required");
  }

  session.accessToken = payload.access_token;
  session.refreshToken = payload.refresh_token ?? session.refreshToken;
  session.expiresAt = Date.now() + payload.expires_in * 1000;
  await session.save();
}

export async function getValidAccessToken(session: DashboardSession) {
  if (!session.accessToken || !session.expiresAt) {
    throw new AppError("Connect your Jira account to continue.", 401, "not_authenticated");
  }

  if (session.expiresAt <= Date.now() + 60_000) {
    await refreshAccessToken(session);
  }

  return session.accessToken;
}

export async function getAccessibleSites(session: DashboardSession): Promise<JiraSite[]> {
  const accessToken = await getValidAccessToken(session);
  const response = await fetch(RESOURCES_URL, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new AppError("Your Jira session expired. Connect to Jira again.", 401, "reauth_required");
    }
    throw new AppError("Jira could not return the sites available to this account.", 502, "jira_sites_failed");
  }

  const payload: unknown = await response.json();
  if (!Array.isArray(payload)) {
    throw new AppError("Jira returned an unexpected site list.", 502, "invalid_jira_response");
  }

  return payload
    .filter(isResource)
    .map((resource) => ({ id: resource.id, name: resource.name, url: resource.url }));
}

export async function saveSelectedSite(session: DashboardSession, site: JiraSite) {
  session.cloudId = site.id;
  session.siteUrl = site.url;
  session.accountId = undefined;
  session.boardId = undefined;
  session.storyPointFieldId = undefined;
  session.blockedFieldId = undefined;
  session.blockedValue = undefined;
  await session.save();
}

function isResource(value: unknown): value is JiraSite {
  if (!value || typeof value !== "object") return false;
  const resource = value as Record<string, unknown>;
  return (
    typeof resource.id === "string" &&
    typeof resource.name === "string" &&
    typeof resource.url === "string"
  );
}
