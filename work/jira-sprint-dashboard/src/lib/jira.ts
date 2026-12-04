import "server-only";
import { AppError } from "@/lib/errors";
import { getValidAccessToken } from "@/lib/oauth";
import type { DashboardSession } from "@/lib/types";

const API_ORIGIN = "https://api.atlassian.com";

export async function jiraFetch(
  session: DashboardSession,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  if (!session.cloudId) {
    throw new AppError("Select a Jira site to continue.", 409, "site_not_selected");
  }

  const accessToken = await getValidAccessToken(session);
  const url = `${API_ORIGIN}/ex/jira/${encodeURIComponent(session.cloudId)}${path}`;
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...init?.headers,
    },
    cache: "no-store",
  });

  if (response.status === 401) {
    throw new AppError("Jira rejected this session. Connect your account again.", 401, "reauth_required");
  }
  if (response.status === 403) {
    throw new AppError(
      "Jira denied access. Check this account’s board permissions and the OAuth scopes.",
      403,
      "jira_forbidden",
    );
  }
  if (response.status === 429) {
    throw new AppError("Jira is rate-limiting requests. Wait briefly and try again.", 429, "jira_rate_limited");
  }
  if (!response.ok) {
    throw new AppError(`Jira returned an error (${response.status}).`, 502, "jira_request_failed");
  }

  return response;
}

export async function jiraJson<T>(
  session: DashboardSession,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await jiraFetch(session, path, init);
  return (await response.json()) as T;
}

export async function jiraOptionalJson(
  session: DashboardSession,
  path: string,
): Promise<{ available: true; data: unknown } | { available: false }> {
  if (!session.cloudId) {
    throw new AppError("Select a Jira site to continue.", 409, "site_not_selected");
  }

  const accessToken = await getValidAccessToken(session);
  const response = await fetch(
    `${API_ORIGIN}/ex/jira/${encodeURIComponent(session.cloudId)}${path}`,
    {
      headers: { Accept: "application/json", Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    },
  );

  if (response.status === 403 || response.status === 404 || response.status === 410) {
    return { available: false };
  }
  if (!response.ok) {
    if (response.status === 401) {
      throw new AppError("Jira rejected this session. Connect your account again.", 401, "reauth_required");
    }
    if (response.status === 429) {
      throw new AppError("Jira is rate-limiting requests. Wait briefly and try again.", 429, "jira_rate_limited");
    }
    throw new AppError(`Jira returned an error (${response.status}).`, 502, "jira_request_failed");
  }

  return { available: true, data: await response.json() };
}

export function requireConfiguredBoard(session: DashboardSession) {
  if (!session.boardId) {
    throw new AppError("Select a Jira board to continue.", 409, "board_not_selected");
  }
}
