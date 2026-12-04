import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DynamoDBClient,
} from "@aws-sdk/client-dynamodb";
import {
  GetCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";
import { AppError } from "@/lib/errors";
import type { BurndownPoint, NormalizedIssue } from "@/lib/types";
import type { SprintMetrics } from "@/lib/metrics";

interface SprintSnapshot {
  pk: string;
  sk: string;
  date: string;
  observedAt: string;
  totalPoints: number;
  completedPoints: number;
  remainingPoints: number;
  issueKeys: string[];
  pointsByIssue: Record<string, number>;
  expiresAt: number;
}

interface SnapshotIdentity {
  accountId: string;
  cloudId: string;
  boardId: number;
  sprintId: number;
}

export type GoalHealthStatus = "on-track" | "at-risk" | "achieved";
interface GoalStatusEntry {
  status: GoalHealthStatus;
  expiresAt: number;
}

export interface SnapshotSummary {
  points: BurndownPoint[];
  addedIssueCount: number;
  removedIssueCount: number;
  addedPoints: number | null;
  removedPoints: number | null;
  trackedSince: string | null;
  isNew: boolean;
}

const RETENTION_DAYS = 180;
const MIN_WRITE_INTERVAL_MS = 30 * 60 * 1000;
let dynamoClient: DynamoDBDocumentClient | undefined;

export async function getSprintGoalStatus(
  identity: Omit<SnapshotIdentity, "accountId">,
): Promise<GoalHealthStatus | null> {
  const key = goalStorageKey(identity);
  if (process.env.DASHBOARD_SNAPSHOT_TABLE) {
    const result = await getDynamoClient().send(
      new GetCommand({
        TableName: process.env.DASHBOARD_SNAPSHOT_TABLE,
        Key: { pk: key.pk, sk: key.sk },
      }),
    );
    return result.Item &&
      typeof result.Item.expiresAt === "number" &&
      result.Item.expiresAt > Math.floor(Date.now() / 1000) &&
      isGoalHealthStatus(result.Item.status)
      ? result.Item.status
      : null;
  }

  if (process.env.NODE_ENV === "production") {
    throw new AppError(
      "Set DASHBOARD_SNAPSHOT_TABLE for production sprint goal status.",
      503,
      "snapshot_storage_not_configured",
    );
  }

  const filePath = path.join(process.cwd(), "data", "goal-status.json");
  let content: string;
  try {
    content = await readFile(filePath, "utf8");
  } catch (error) {
    if (isFileNotFound(error)) return null;
    throw error;
  }
  const values: unknown = JSON.parse(content);
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new AppError("Local goal-status storage is invalid JSON data.", 500, "snapshot_storage_invalid");
  }
  const entry = (values as Record<string, unknown>)[`${key.pk}#${key.sk}`];
  if (!entry || typeof entry !== "object") return null;
  const stored = entry as Partial<GoalStatusEntry>;
  return stored.expiresAt &&
    stored.expiresAt > Math.floor(Date.now() / 1000) &&
    isGoalHealthStatus(stored.status)
    ? stored.status
    : null;
}

export async function saveSprintGoalStatus(
  identity: Omit<SnapshotIdentity, "accountId">,
  status: GoalHealthStatus,
) {
  const key = goalStorageKey(identity);
  const expiresAt = Math.floor(Date.now() / 1000) + RETENTION_DAYS * 86_400;
  if (process.env.DASHBOARD_SNAPSHOT_TABLE) {
    await getDynamoClient().send(
      new PutCommand({
        TableName: process.env.DASHBOARD_SNAPSHOT_TABLE,
        Item: { ...key, status, expiresAt },
      }),
    );
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new AppError(
      "Set DASHBOARD_SNAPSHOT_TABLE for production sprint goal status.",
      503,
      "snapshot_storage_not_configured",
    );
  }

  const filePath = path.join(process.cwd(), "data", "goal-status.json");
  const content = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isFileNotFound(error)) return "{}";
    throw error;
  });
  const values: unknown = JSON.parse(content);
  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new AppError("Local goal-status storage is invalid JSON data.", 500, "snapshot_storage_invalid");
  }
  (values as Record<string, GoalStatusEntry>)[`${key.pk}#${key.sk}`] = { status, expiresAt };
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(values), "utf8");
}

export async function recordSprintSnapshot(
  identity: SnapshotIdentity,
  issues: NormalizedIssue[],
  metrics: SprintMetrics,
  now = new Date(),
): Promise<SnapshotSummary> {
  const pk = [
    identity.accountId,
    identity.cloudId,
    identity.boardId,
    identity.sprintId,
  ].join("#");
  const date = now.toISOString().slice(0, 10);
  const current = createSnapshot(pk, date, issues, metrics, now);
  const history = await readHistory(pk);
  const latest = history.at(-1);

  if (!latest || latest.date !== date) {
    await writeSnapshot(current);
    history.push(current);
  } else if (now.getTime() - new Date(latest.observedAt).getTime() >= MIN_WRITE_INTERVAL_MS) {
    await writeSnapshot(current);
    history[history.length - 1] = current;
  } else {
    history[history.length - 1] = {
      ...latest,
      ...current,
    };
  }

  return summarizeSnapshots(history, current);
}

function summarizeSnapshots(history: SprintSnapshot[], current: SprintSnapshot): SnapshotSummary {
  const first = history[0];
  const baseline = first?.pointsByIssue ?? {};
  const currentPoints = current.pointsByIssue;
  const currentKeys = new Set(current.issueKeys);
  const baselineKeys = new Set(Object.keys(baseline));
  const addedKeys = [...currentKeys].filter((key) => !baselineKeys.has(key));
  const removedKeys = [...baselineKeys].filter((key) => !currentKeys.has(key));

  const byDate = new Map<string, SprintSnapshot>();
  for (const snapshot of history) byDate.set(snapshot.date, snapshot);
  byDate.set(current.date, current);
  const points = [...byDate.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((snapshot) => ({
      date: snapshot.date,
      remainingPoints: snapshot.remainingPoints,
      completedPoints: snapshot.completedPoints,
    }));

  return {
    points,
    addedIssueCount: addedKeys.length,
    removedIssueCount: removedKeys.length,
    addedPoints: sumPoints(addedKeys, currentPoints),
    removedPoints: sumPoints(removedKeys, baseline),
    trackedSince: first?.observedAt ?? current.observedAt,
    isNew: new Set(history.map((snapshot) => snapshot.date)).size < 2,
  };
}

function createSnapshot(
  pk: string,
  date: string,
  issues: NormalizedIssue[],
  metrics: SprintMetrics,
  now: Date,
): SprintSnapshot {
  const pointsByIssue: Record<string, number> = {};
  for (const issue of issues) {
    if (issue.points !== null) pointsByIssue[issue.key] = issue.points;
  }

  return {
    pk,
    sk: date,
    date,
    observedAt: now.toISOString(),
    totalPoints: metrics.totalPoints,
    completedPoints: metrics.completedPoints,
    remainingPoints: metrics.remainingPoints,
    issueKeys: issues.map((issue) => issue.key),
    pointsByIssue,
    expiresAt: Math.floor(now.getTime() / 1000) + RETENTION_DAYS * 86_400,
  };
}

function sumPoints(keys: string[], pointsByIssue: Record<string, number>): number | null {
  if (keys.some((key) => !Object.hasOwn(pointsByIssue, key))) return null;
  return Math.round(keys.reduce((total, key) => total + pointsByIssue[key], 0) * 100) / 100;
}

async function readHistory(pk: string): Promise<SprintSnapshot[]> {
  if (process.env.DASHBOARD_SNAPSHOT_TABLE) {
    const result = await getDynamoClient().send(
      new QueryCommand({
        TableName: process.env.DASHBOARD_SNAPSHOT_TABLE,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": pk },
        ScanIndexForward: true,
        Limit: RETENTION_DAYS,
      }),
    );
    return ((result.Items ?? []) as SprintSnapshot[])
      .filter((snapshot) => snapshot.expiresAt > Math.floor(Date.now() / 1000))
      .slice(-RETENTION_DAYS);
  }

  if (process.env.NODE_ENV === "production") {
    throw new AppError(
      "Set DASHBOARD_SNAPSHOT_TABLE for production burndown history.",
      503,
      "snapshot_storage_not_configured",
    );
  }

  const filePath = getLocalSnapshotPath();
  try {
    const content = await readFile(filePath, "utf8");
    const items: unknown = JSON.parse(content);
    if (!Array.isArray(items) || items.some((item) => !isSnapshot(item))) {
      throw new AppError("Local snapshot storage is invalid JSON data.", 500, "snapshot_storage_invalid");
    }
    return items
      .filter((snapshot) => snapshot.pk === pk && snapshot.expiresAt > Math.floor(Date.now() / 1000))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-RETENTION_DAYS);
  } catch (error) {
    if (isFileNotFound(error)) return [];
    throw error;
  }
}

async function writeSnapshot(snapshot: SprintSnapshot) {
  if (process.env.DASHBOARD_SNAPSHOT_TABLE) {
    await getDynamoClient().send(
      new PutCommand({
        TableName: process.env.DASHBOARD_SNAPSHOT_TABLE,
        Item: snapshot,
      }),
    );
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new AppError(
      "Set DASHBOARD_SNAPSHOT_TABLE for production burndown history.",
      503,
      "snapshot_storage_not_configured",
    );
  }

  const filePath = getLocalSnapshotPath();
  const directory = path.dirname(filePath);
  const content = await readFile(filePath, "utf8").catch((error: unknown) => {
    if (isFileNotFound(error)) return "[]";
    throw error;
  });
  const items: unknown = JSON.parse(content);
  if (!Array.isArray(items) || items.some((item) => !isSnapshot(item))) {
    throw new AppError("Local snapshot storage is invalid JSON data.", 500, "snapshot_storage_invalid");
  }
  const next = items.filter(
    (item) =>
      item.expiresAt > Math.floor(Date.now() / 1000) &&
      (item.pk !== snapshot.pk || item.sk !== snapshot.sk),
  );
  next.push(snapshot);
  await mkdir(directory, { recursive: true });
  await writeFile(filePath, JSON.stringify(next), "utf8");
}

function getLocalSnapshotPath() {
  return path.join(process.cwd(), "data", "snapshots.json");
}

function goalStorageKey(identity: Omit<SnapshotIdentity, "accountId">) {
  return {
    pk: `goal#${identity.cloudId}#${identity.boardId}`,
    sk: `sprint#${identity.sprintId}`,
  };
}

function getDynamoClient() {
  if (!process.env.AWS_REGION) {
    throw new AppError("Set AWS_REGION to use DynamoDB snapshot storage.", 503, "aws_not_configured");
  }
  dynamoClient ??= DynamoDBDocumentClient.from(new DynamoDBClient({ region: process.env.AWS_REGION }));
  return dynamoClient;
}

function isGoalHealthStatus(value: unknown): value is GoalHealthStatus {
  return value === "on-track" || value === "at-risk" || value === "achieved";
}

function isSnapshot(value: unknown): value is SprintSnapshot {
  if (!value || typeof value !== "object") return false;
  const snapshot = value as Partial<SprintSnapshot>;
  return (
    typeof snapshot.pk === "string" &&
    typeof snapshot.sk === "string" &&
    typeof snapshot.date === "string" &&
    typeof snapshot.observedAt === "string" &&
    typeof snapshot.expiresAt === "number" &&
    Array.isArray(snapshot.issueKeys) &&
    typeof snapshot.pointsByIssue === "object" &&
    snapshot.pointsByIssue !== null
  );
}

function isFileNotFound(error: unknown): error is NodeJS.ErrnoException {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "ENOENT");
}
