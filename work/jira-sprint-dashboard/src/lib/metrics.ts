import type { JiraIssue, NormalizedIssue } from "@/lib/types";

export interface AssigneeWorkload {
  id: string;
  name: string;
  avatarUrl?: string;
  remainingPoints: number;
  issueCount: number;
}

export interface SprintMetrics {
  totalPoints: number;
  completedPoints: number;
  remainingPoints: number;
  completedIssueCount: number;
  remainingIssueCount: number;
  missingEstimateCount: number;
  completionPercent: number | null;
  workload: AssigneeWorkload[];
}

export function normalizeIssues(
  issues: JiraIssue[],
  options: {
    siteUrl: string;
    storyPointFieldId: string;
    blockedFieldId: string;
    blockedValue: string;
    staleAfterBusinessDays: number;
    now?: Date;
  },
): NormalizedIssue[] {
  const now = options.now ?? new Date();
  return issues.map((issue) => {
    const fields = issue.fields;
    const status = fields.status;
    const statusCategory = status?.statusCategory?.key ?? "";
    const assignee = fields.assignee;
    const rawPoints = fields[options.storyPointFieldId];
    const points = parsePoints(rawPoints);
    const labels = Array.isArray(fields.labels)
      ? fields.labels.filter((label): label is string => typeof label === "string")
      : [];
    const updatedAt = typeof fields.updated === "string" ? fields.updated : null;
    const isDone = statusCategory === "done";

    return {
      id: issue.id,
      key: issue.key,
      summary: typeof fields.summary === "string" ? fields.summary : issue.key,
      url: `${options.siteUrl.replace(/\/+$/, "")}/browse/${encodeURIComponent(issue.key)}`,
      status: status?.name ?? "Unknown",
      statusCategory,
      points,
      assignee:
        assignee && typeof assignee.accountId === "string"
          ? {
              accountId: assignee.accountId,
              name: assignee.displayName ?? "Jira user",
              ...(assignee.avatarUrls?.["48x48"]
                ? { avatarUrl: assignee.avatarUrls["48x48"] }
                : {}),
            }
          : null,
      labels,
      updatedAt,
      isBlocked: valueMatches(fields[options.blockedFieldId], options.blockedValue),
      isDone,
      isStale:
        !isDone &&
        updatedAt !== null &&
        businessDaysSince(updatedAt, now) >= options.staleAfterBusinessDays,
    };
  });
}

export function calculateSprintMetrics(issues: NormalizedIssue[]): SprintMetrics {
  let totalPoints = 0;
  let completedPoints = 0;
  let completedIssueCount = 0;
  let remainingIssueCount = 0;
  let missingEstimateCount = 0;
  const workload = new Map<string, AssigneeWorkload>();

  for (const issue of issues) {
    if (issue.points === null) {
      missingEstimateCount += 1;
    } else {
      totalPoints += issue.points;
    }

    if (issue.isDone) {
      completedIssueCount += 1;
      if (issue.points !== null) completedPoints += issue.points;
      continue;
    }

    remainingIssueCount += 1;
    const id = issue.assignee?.accountId ?? "unassigned";
    const name = issue.assignee?.name ?? "Unassigned";
    const current = workload.get(id) ?? {
      id,
      name,
      ...(issue.assignee?.avatarUrl ? { avatarUrl: issue.assignee.avatarUrl } : {}),
      remainingPoints: 0,
      issueCount: 0,
    };
    current.issueCount += 1;
    if (issue.points !== null) current.remainingPoints += issue.points;
    workload.set(id, current);
  }

  return {
    totalPoints: roundPoints(totalPoints),
    completedPoints: roundPoints(completedPoints),
    remainingPoints: roundPoints(totalPoints - completedPoints),
    completedIssueCount,
    remainingIssueCount,
    missingEstimateCount,
    completionPercent:
      totalPoints > 0 ? Math.round((completedPoints / totalPoints) * 100) : null,
    workload: [...workload.values()].sort((a, b) => b.remainingPoints - a.remainingPoints),
  };
}

export function businessDaysSince(value: string, now: Date): number {
  const updatedAt = new Date(value);
  if (Number.isNaN(updatedAt.getTime())) return 0;

  const start = Date.UTC(
    updatedAt.getUTCFullYear(),
    updatedAt.getUTCMonth(),
    updatedAt.getUTCDate(),
  );
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let count = 0;

  for (let cursor = start + 86_400_000; cursor <= end; cursor += 86_400_000) {
    const weekday = new Date(cursor).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }

  const nowWeekday = now.getUTCDay();
  const isBeforeUpdateTime =
    now.getUTCHours() * 3600 + now.getUTCMinutes() * 60 + now.getUTCSeconds() <
    updatedAt.getUTCHours() * 3600 +
      updatedAt.getUTCMinutes() * 60 +
      updatedAt.getUTCSeconds();
  if (count > 0 && nowWeekday !== 0 && nowWeekday !== 6 && isBeforeUpdateTime) {
    count -= 1;
  }

  return count;
}

export function parsePoints(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const points = Number(value);
  return Number.isFinite(points) && points >= 0 ? points : null;
}

function valueMatches(value: unknown, expected: string): boolean {
  const normalizedExpected = expected.trim().toLocaleLowerCase();
  if (!normalizedExpected) return false;
  if (Array.isArray(value)) return value.some((entry) => valueMatches(entry, expected));
  if (typeof value === "boolean" || typeof value === "number") {
    return String(value).toLocaleLowerCase() === normalizedExpected;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return ["value", "name", "label"].some(
      (key) => typeof record[key] === "string" && valueMatches(record[key], expected),
    );
  }
  return typeof value === "string" && value.trim().toLocaleLowerCase() === normalizedExpected;
}

function roundPoints(value: number) {
  return Math.round(value * 100) / 100;
}
