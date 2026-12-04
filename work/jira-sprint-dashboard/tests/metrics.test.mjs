import assert from "node:assert/strict";
import test from "node:test";
import {
  businessDaysSince,
  calculateSprintMetrics,
  normalizeIssues,
} from "../src/lib/metrics.ts";

test("sprint totals include completed points and count unestimated issues", () => {
  const issues = [
    normalizedIssue("APP-1", 3, true, "alice"),
    normalizedIssue("APP-2", 5, false, "alice"),
    normalizedIssue("APP-3", null, false, null),
  ];

  assert.deepEqual(calculateSprintMetrics(issues), {
    totalPoints: 8,
    completedPoints: 3,
    remainingPoints: 5,
    completedIssueCount: 1,
    remainingIssueCount: 2,
    missingEstimateCount: 1,
    completionPercent: 38,
    workload: [
      {
        id: "alice",
        name: "Alice",
        remainingPoints: 5,
        issueCount: 1,
      },
      {
        id: "unassigned",
        name: "Unassigned",
        remainingPoints: 0,
        issueCount: 1,
      },
    ],
  });
});

test("business-day aging excludes weekends", () => {
  const monday = new Date("2026-12-07T12:00:00.000Z");
  const sunday = new Date("2026-12-06T12:00:00.000Z");
  assert.equal(businessDaysSince("2026-12-04T09:00:00.000Z", monday), 1);
  assert.equal(businessDaysSince("2026-12-05T09:00:00.000Z", sunday), 0);
  assert.equal(
    businessDaysSince("2026-12-01T11:00:00.000Z", new Date("2026-12-04T10:00:00.000Z")),
    2,
  );
});

test("issue normalization matches blocked labels and Jira status categories", () => {
  const [blocked, done] = normalizeIssues(
    [
      {
        id: "1",
        key: "APP-1",
        fields: {
          summary: "Waiting on review",
          status: { name: "In Progress", statusCategory: { key: "indeterminate" } },
          assignee: null,
          labels: ["blocked"],
          updated: "2026-12-01T10:00:00.000Z",
          customfield_points: "2",
        },
      },
      {
        id: "2",
        key: "APP-2",
        fields: {
          summary: "Shipped",
          status: { name: "Done", statusCategory: { key: "done" } },
          assignee: null,
          labels: [],
          updated: "2026-12-01T10:00:00.000Z",
          customfield_points: 3,
        },
      },
    ],
    {
      siteUrl: "https://example.atlassian.net",
      storyPointFieldId: "customfield_points",
      blockedFieldId: "labels",
      blockedValue: "blocked",
      staleAfterBusinessDays: 3,
      now: new Date("2026-12-07T12:00:00.000Z"),
    },
  );

  assert.equal(blocked.isBlocked, true);
  assert.equal(blocked.isStale, true);
  assert.equal(blocked.points, 2);
  assert.equal(done.isDone, true);
  assert.equal(done.isStale, false);
  assert.equal(blocked.url, "https://example.atlassian.net/browse/APP-1");
});

function normalizedIssue(key, points, isDone, accountId) {
  return {
    id: key,
    key,
    summary: key,
    url: `https://example.atlassian.net/browse/${key}`,
    status: isDone ? "Done" : "In Progress",
    statusCategory: isDone ? "done" : "indeterminate",
    points,
    assignee: accountId
      ? { accountId, name: "Alice" }
      : null,
    labels: [],
    updatedAt: null,
    isBlocked: false,
    isDone,
    isStale: false,
  };
}
