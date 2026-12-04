import "server-only";
import { AppError } from "@/lib/errors";
import { jiraJson, jiraOptionalJson, requireConfiguredBoard } from "@/lib/jira";
import { calculateSprintMetrics, normalizeIssues } from "@/lib/metrics";
import { getSprintGoalStatus, recordSprintSnapshot } from "@/lib/snapshots";
import type {
  BurndownPoint,
  DashboardSession,
  JiraIssue,
  JiraSprint,
} from "@/lib/types";

interface SprintPage {
  values?: JiraSprint[];
}

interface IssuePage {
  values?: JiraIssue[];
  isLast?: boolean;
}

interface BoardResponse {
  id: number;
  name: string;
  type: string;
  location?: {
    projectKey?: string;
    projectName?: string;
  };
}

interface NativeScope {
  addedKeys: string[];
  removedKeys: string[];
}

export async function getDashboardData(session: DashboardSession) {
  requireConfiguredBoard(session);
  if (!session.storyPointFieldId || !session.blockedFieldId || !session.blockedValue) {
    throw new AppError("Finish the board’s field setup to view sprint metrics.", 409, "setup_incomplete");
  }
  if (!session.siteUrl || !session.cloudId) {
    throw new AppError("Select a Jira site to continue.", 409, "site_not_selected");
  }

  const [board, sprintPage] = await Promise.all([
    jiraJson<BoardResponse>(session, `/rest/agile/1.0/board/${session.boardId}`),
    jiraJson<SprintPage>(
      session,
      `/rest/agile/1.0/board/${session.boardId}/sprint?state=active&maxResults=50`,
    ),
  ]);
  const sprint = (sprintPage.values ?? [])
    .filter((candidate) => candidate.state === "active")
    .sort((a, b) => Date.parse(b.startDate ?? "") - Date.parse(a.startDate ?? ""))[0];

  if (!sprint) {
    return {
      board: { id: board.id, name: board.name, type: board.type },
      sprint: null,
    };
  }

  const [rawIssues, scopeReport, burndownReport] = await Promise.all([
    getSprintIssues(session, sprint.id),
    jiraOptionalJson(
      session,
      `/rest/greenhopper/1.0/rapid/charts/sprintreport?rapidViewId=${board.id}&sprintId=${sprint.id}`,
    ),
    jiraOptionalJson(
      session,
      `/rest/greenhopper/1.0/rapid/charts/scopechangeburndownchart.json?rapidViewId=${board.id}&sprintId=${sprint.id}`,
    ),
  ]);

  const accountId = await getAccountId(session);
  const goalStatus = await getSprintGoalStatus({
    cloudId: session.cloudId,
    boardId: board.id,
    sprintId: sprint.id,
  });
  const issues = normalizeIssues(rawIssues, {
    siteUrl: session.siteUrl,
    storyPointFieldId: session.storyPointFieldId,
    blockedFieldId: session.blockedFieldId,
    blockedValue: session.blockedValue,
    staleAfterBusinessDays: session.staleAfterBusinessDays ?? 3,
  });
  const metrics = calculateSprintMetrics(issues);
  const snapshot = await recordSprintSnapshot(
    {
      accountId,
      cloudId: session.cloudId,
      boardId: board.id,
      sprintId: sprint.id,
    },
    issues,
    metrics,
  );
  const nativeScope = scopeReport.available ? parseNativeScope(scopeReport.data) : null;
  const nativeBurndown = burndownReport.available ? parseNativeBurndown(burndownReport.data) : null;
  const currentPoints = new Map(issues.map((issue) => [issue.key, issue.points]));
  const addedKeys = nativeScope?.addedKeys ?? [];
  const removedKeys = nativeScope?.removedKeys ?? [];
  const nativeAddedPoints = sumKnownPoints(addedKeys, currentPoints);

  return {
    board: { id: board.id, name: board.name, type: board.type },
    sprint: {
      id: sprint.id,
      name: sprint.name,
      startDate: sprint.startDate ?? null,
      endDate: sprint.endDate ?? null,
      goal: sprint.goal ?? "",
      goalStatus,
    },
    metrics,
    scopeChanges: nativeScope
      ? {
          source: "jira" as const,
          addedIssueCount: addedKeys.length,
          removedIssueCount: removedKeys.length,
          addedPoints: nativeAddedPoints,
          removedPoints: null,
          trackedSince: sprint.startDate ?? null,
          notice:
            nativeAddedPoints === null || removedKeys.length > 0
              ? "Jira provided scope-change issue counts; complete story-point totals were not available."
              : null,
        }
      : {
          source: "snapshot" as const,
          addedIssueCount: snapshot.addedIssueCount,
          removedIssueCount: snapshot.removedIssueCount,
          addedPoints: snapshot.addedPoints,
          removedPoints: snapshot.removedPoints,
          trackedSince: snapshot.trackedSince,
          notice: snapshot.isNew
            ? "Snapshot tracking starts now. Scope changes are measured from this point, not from sprint start."
            : "Snapshot fallback measures changes since tracking began, not every change since sprint start.",
        },
    burndown: {
      source: nativeBurndown ? ("jira" as const) : ("snapshot" as const),
      points: nativeBurndown ?? snapshot.points,
      notice: nativeBurndown
        ? null
        : "Jira’s native burndown data was unavailable; this chart uses daily snapshots from when tracking began.",
    },
    blockedIssues: issues.filter((issue) => issue.isBlocked && !issue.isDone),
    staleIssues: issues.filter((issue) => issue.isStale),
    workload: metrics.workload,
    estimatesMissing: metrics.missingEstimateCount > 0,
    issueCount: issues.length,
    staleAfterBusinessDays: session.staleAfterBusinessDays ?? 3,
  };
}

async function getSprintIssues(session: DashboardSession, sprintId: number) {
  const issues: JiraIssue[] = [];
  let startAt = 0;
  const fields = [
    "summary",
    "status",
    "assignee",
    "labels",
    "created",
    "updated",
    session.storyPointFieldId,
    session.blockedFieldId,
  ].filter((field): field is string => Boolean(field));

  while (startAt < 5000) {
    const query = new URLSearchParams({
      startAt: String(startAt),
      maxResults: "50",
      fields: [...new Set(fields)].join(","),
    });
    const page = await jiraJson<IssuePage>(
      session,
      `/rest/agile/1.0/sprint/${sprintId}/issue?${query.toString()}`,
    );
    const values = page.values ?? [];
    issues.push(...values);
    if (page.isLast || values.length === 0) return issues;
    startAt += values.length;
  }

  throw new AppError(
    "This sprint exceeds the dashboard’s supported issue limit. Narrow the board filter before continuing.",
    422,
    "sprint_too_large",
  );
}

async function getAccountId(session: DashboardSession) {
  if (session.accountId) return session.accountId;
  const myself = await jiraJson<{ accountId?: string }>(session, "/rest/api/3/myself");
  if (!myself.accountId) {
    throw new AppError("Jira did not return the signed-in account identifier.", 502, "invalid_jira_response");
  }
  session.accountId = myself.accountId;
  await session.save();
  return myself.accountId;
}

function parseNativeScope(value: unknown): NativeScope | null {
  const root = asRecord(value);
  const contents = asRecord(root?.contents) ?? root;
  if (!contents) return null;

  const added = readIssueKeys(contents.issueKeysAddedDuringSprint ?? contents.issuesAddedDuringSprint);
  const removed = readIssueKeys(
    contents.issueKeysRemovedFromSprint ??
      contents.issueKeysPuntedFromSprint ??
      contents.puntedIssues ??
      contents.issuesRemovedFromSprint,
  );

  if (!added.available && !removed.available) return null;
  return { addedKeys: added.keys, removedKeys: removed.keys };
}

function parseNativeBurndown(value: unknown): BurndownPoint[] | null {
  const root = asRecord(value);
  if (!root) return null;

  const candidates = [
    root.days,
    root.dailyData,
    root.series,
    root.chartData,
    asRecord(root.completeData)?.days,
  ];

  for (const candidate of candidates) {
    if (!Array.isArray(candidate)) continue;
    const points = candidate.map(parseBurndownPoint).filter(isBurndownPoint);
    if (points.length > 0) return points.sort((a, b) => a.date.localeCompare(b.date));
  }

  return null;
}

function parseBurndownPoint(value: unknown): BurndownPoint | null {
  const point = asRecord(value);
  if (!point) return null;

  const date = firstString(point.date, point.dateString, point.timestamp, point.day);
  const remaining = firstNumber(
    point.remainingPoints,
    point.remainingEstimate,
    point.remaining,
    point.remainingStatistic,
  );
  const completed = firstNumber(
    point.completedPoints,
    point.completedEstimate,
    point.completed,
  );
  if (!date || remaining === null) return null;

  return { date: date.slice(0, 10), remainingPoints: remaining, completedPoints: completed ?? 0 };
}

function readIssueKeys(value: unknown): { available: boolean; keys: string[] } {
  if (!Array.isArray(value)) return { available: false, keys: [] };
  const keys = value
    .map((item) => {
      if (typeof item === "string") return item;
      const record = asRecord(item);
      return firstString(record?.key, record?.issueKey);
    })
    .filter((key): key is string => Boolean(key));
  return { available: true, keys };
}

function sumKnownPoints(keys: string[], pointMap: Map<string, number | null>) {
  if (keys.length === 0) return 0;
  let total = 0;
  for (const key of keys) {
    const points = pointMap.get(key);
    if (points === undefined || points === null) return null;
    total += points;
  }
  return Math.round(total * 100) / 100;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function firstString(...values: unknown[]): string | null {
  return values.find((value): value is string => typeof value === "string") ?? null;
}

function firstNumber(...values: unknown[]): number | null {
  return values.find((value): value is number => typeof value === "number" && Number.isFinite(value)) ?? null;
}

function isBurndownPoint(value: BurndownPoint | null): value is BurndownPoint {
  return value !== null;
}
