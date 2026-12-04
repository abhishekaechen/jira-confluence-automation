"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AssigneeWorkload } from "@/lib/metrics";
import type { JiraBoard, JiraField, JiraSite, NormalizedIssue } from "@/lib/types";

interface SessionState {
  authenticated: boolean;
  oauthConfigured: boolean;
  cloudId: string | null;
  siteUrl: string | null;
  boardId: number | null;
  storyPointFieldId: string | null;
  blockedFieldId: string | null;
  blockedValue: string | null;
  staleAfterBusinessDays: number;
}

interface FieldResponse {
  storyPointFields: JiraField[];
  blockedFields: JiraField[];
  settings: {
    storyPointFieldId: string | null;
    blockedFieldId: string | null;
    blockedValue: string;
    staleAfterBusinessDays: number;
  };
}

interface DashboardResponse {
  board: { id: number; name: string; type: string };
  sprint: null | {
    id: number;
    name: string;
    startDate: string | null;
    endDate: string | null;
    goal: string;
    goalStatus: "on-track" | "at-risk" | "achieved" | null;
  };
  metrics?: {
    totalPoints: number;
    completedPoints: number;
    remainingPoints: number;
    completedIssueCount: number;
    remainingIssueCount: number;
    missingEstimateCount: number;
    completionPercent: number | null;
  };
  scopeChanges?: {
    source: "jira" | "snapshot";
    addedIssueCount: number;
    removedIssueCount: number;
    addedPoints: number | null;
    removedPoints: number | null;
    trackedSince: string | null;
    notice: string | null;
  };
  burndown?: {
    source: "jira" | "snapshot";
    points: Array<{
      date: string;
      remainingPoints: number;
      completedPoints: number;
    }>;
    notice: string | null;
  };
  blockedIssues?: NormalizedIssue[];
  staleIssues?: NormalizedIssue[];
  workload?: AssigneeWorkload[];
  estimatesMissing?: boolean;
  issueCount?: number;
  staleAfterBusinessDays?: number;
}

class RequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });
  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new RequestError(
      payload.error ?? `Request failed (${response.status}).`,
      payload.code ?? "request_failed",
    );
  }
  return payload as T;
}

export default function Dashboard() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [sites, setSites] = useState<JiraSite[]>([]);
  const [boards, setBoards] = useState<JiraBoard[]>([]);
  const [fields, setFields] = useState<FieldResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [siteChoice, setSiteChoice] = useState("");
  const [boardChoice, setBoardChoice] = useState("");
  const [storyPointFieldId, setStoryPointFieldId] = useState("");
  const [blockedFieldId, setBlockedFieldId] = useState("");
  const [blockedValue, setBlockedValue] = useState("blocked");
  const [staleDays, setStaleDays] = useState(3);
  const [goalStatus, setGoalStatus] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const refreshDashboard = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const data = await requestJson<DashboardResponse>("/api/dashboard");
      setDashboard(data);
      setGoalStatus(data.sprint?.goalStatus ?? "");
      setLastUpdated(new Date());
      setError(null);
    } catch (caught) {
      setError(toRequestError(caught));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const nextSession = await requestJson<SessionState>("/api/session");
      setSession(nextSession);
      setDashboard(null);
      setSites([]);
      setBoards([]);
      setFields(null);

      if (!nextSession.authenticated) return;

      const siteResponse = await requestJson<{ sites: JiraSite[] }>("/api/jira/sites");
      setSites(siteResponse.sites);
      setSiteChoice(nextSession.cloudId ?? siteResponse.sites[0]?.id ?? "");
      if (!nextSession.cloudId) return;

      const [boardResponse, fieldResponse] = await Promise.all([
        requestJson<{ boards: JiraBoard[]; selectedBoardId: number | null }>("/api/jira/boards"),
        requestJson<FieldResponse>("/api/jira/fields"),
      ]);
      setBoards(boardResponse.boards);
      setFields(fieldResponse);
      setBoardChoice(
        nextSession.boardId !== null
          ? String(nextSession.boardId)
          : String(boardResponse.boards[0]?.id ?? ""),
      );
      setStoryPointFieldId(
        nextSession.storyPointFieldId ??
          fieldResponse.settings.storyPointFieldId ??
          fieldResponse.storyPointFields.find((field) => /story\s*points?/i.test(field.name))?.id ??
          fieldResponse.storyPointFields[0]?.id ??
          "",
      );
      setBlockedFieldId(
        nextSession.blockedFieldId ??
          fieldResponse.settings.blockedFieldId ??
          fieldResponse.blockedFields.find((field) => field.id === "labels")?.id ??
          fieldResponse.blockedFields[0]?.id ??
          "",
      );
      setBlockedValue(fieldResponse.settings.blockedValue || "blocked");
      setStaleDays(fieldResponse.settings.staleAfterBusinessDays ?? 3);

      if (
        nextSession.boardId !== null &&
        nextSession.storyPointFieldId &&
        nextSession.blockedFieldId &&
        nextSession.blockedValue
      ) {
        const data = await requestJson<DashboardResponse>("/api/dashboard");
        setDashboard(data);
        setGoalStatus(data.sprint?.goalStatus ?? "");
        setLastUpdated(new Date());
      }
    } catch (caught) {
      setError(toRequestError(caught));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshWorkspace();
      const query = new URLSearchParams(window.location.search);
      const authError = query.get("authError");
      if (authError) {
        setError(new RequestError(authErrorMessage(authError), authError));
        window.history.replaceState({}, "", window.location.pathname);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshWorkspace]);

  const isDashboardReady = Boolean(
    session?.authenticated &&
      session.cloudId &&
      session.boardId &&
      session.storyPointFieldId &&
      session.blockedFieldId &&
      session.blockedValue,
  );

  useEffect(() => {
    if (!isDashboardReady) return;
    const timer = window.setInterval(() => {
      void refreshDashboard();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [isDashboardReady, refreshDashboard]);

  const selectedSite = useMemo(
    () => sites.find((site) => site.id === session?.cloudId),
    [sites, session?.cloudId],
  );

  async function selectSite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction(async () => {
      await requestJson("/api/jira/sites", {
        method: "POST",
        body: JSON.stringify({ cloudId: siteChoice }),
      });
      await refreshWorkspace();
    });
  }

  async function selectBoard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction(async () => {
      await requestJson("/api/jira/boards", {
        method: "POST",
        body: JSON.stringify({ boardId: Number(boardChoice) }),
      });
      await refreshWorkspace();
    });
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAction(async () => {
      await requestJson("/api/settings", {
        method: "POST",
        body: JSON.stringify({
          storyPointFieldId,
          blockedFieldId,
          blockedValue,
          staleAfterBusinessDays: staleDays,
        }),
      });
      await refreshWorkspace();
    });
  }

  async function saveGoalStatus(value: string) {
    if (!dashboard?.sprint || !value) return;
    await runAction(async () => {
      await requestJson("/api/goal", {
        method: "POST",
        body: JSON.stringify({ sprintId: dashboard.sprint?.id, status: value }),
      });
      setGoalStatus(value);
    });
  }

  async function logout() {
    await runAction(async () => {
      await requestJson("/api/auth/logout", { method: "POST" });
      await refreshWorkspace();
    });
  }

  async function runAction(action: () => Promise<void>) {
    setIsSaving(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(toRequestError(caught));
    } finally {
      setIsSaving(false);
    }
  }

  const activeBoardName =
    dashboard?.board.name ?? boards.find((board) => board.id === session?.boardId)?.name;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="Sprintline home">
          <span className="brand-mark">
            <Icon name="pulse" size={21} />
          </span>
          <span>Sprintline</span>
        </Link>

        <div className="workspace-switcher">
          <span className="workspace-avatar">A</span>
          <span className="workspace-copy">
            <strong>Delivery workspace</strong>
            <small>Jira team dashboard</small>
          </span>
          <Icon name="chevron" size={15} />
        </div>

        <nav className="side-nav" aria-label="Main navigation">
          <span className="nav-section-label">WORKSPACE</span>
          <a className="nav-item active" href="#overview">
            <Icon name="grid" size={18} />
            <span>Overview</span>
          </a>
          <a className="nav-item" href="#issues">
            <Icon name="list" size={18} />
            <span>Issue health</span>
            {dashboard?.blockedIssues?.length ? (
              <span className="nav-count">{dashboard.blockedIssues.length}</span>
            ) : null}
          </a>
          <a className="nav-item" href="#team">
            <Icon name="users" size={18} />
            <span>Team workload</span>
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="privacy-note">
            <span className="privacy-icon">
              <Icon name="lock" size={15} />
            </span>
            <span>Your Jira access stays yours</span>
          </div>
          <div className="profile">
            <span className="profile-avatar">{session?.authenticated ? "J" : "S"}</span>
            <span className="profile-copy">
              <strong>{session?.authenticated ? "Jira connected" : "Not connected"}</strong>
              <small>{selectedSite?.name ?? "Connect your workspace"}</small>
            </span>
            {session?.authenticated ? (
              <button className="icon-button profile-action" onClick={logout} aria-label="Disconnect Jira">
                <Icon name="logout" size={16} />
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Workspace</span>
            <Icon name="chevron" size={14} />
            <strong>{activeBoardName ?? "Sprint overview"}</strong>
          </div>
          <div className="topbar-actions">
            <span className="refresh-caption">
              {lastUpdated ? `Updated ${formatTime(lastUpdated)}` : "Refreshes every 5 min"}
            </span>
            {isDashboardReady ? (
              <button
                className="button button-secondary refresh-button"
                onClick={() => void refreshDashboard()}
                disabled={isRefreshing}
              >
                <Icon name="refresh" size={16} className={isRefreshing ? "spin" : ""} />
                <span>{isRefreshing ? "Refreshing" : "Refresh"}</span>
              </button>
            ) : null}
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading">
            <div>
              <p className="eyebrow">SPRINT HEALTH</p>
              <h1>Team sprint overview</h1>
              <p className="page-subtitle">
                A clear view of delivery progress, scope movement, and work that needs attention.
              </p>
            </div>
            {dashboard?.sprint ? (
              <div className="sprint-date-chip">
                <span className="live-dot" />
                <span>{dashboard.sprint.name}</span>
                <span className="chip-divider" />
                <span>{formatDateRange(dashboard.sprint.startDate, dashboard.sprint.endDate)}</span>
              </div>
            ) : null}
          </section>

          {error ? <ErrorBanner error={error} /> : null}

          {isLoading ? (
            <LoadingState />
          ) : !session ? (
            <ConfigurationState />
          ) : !session.authenticated ? (
            <ConnectState oauthConfigured={session.oauthConfigured} />
          ) : !session.cloudId ? (
            <SetupCard
              step="01"
              title="Choose your Jira site"
              description="Pick the Jira workspace that contains your team’s sprint board."
              action={selectSite}
              actionLabel="Continue"
              busy={isSaving}
            >
              <label className="field-label" htmlFor="jira-site">
                Jira site
              </label>
              <select
                className="form-control"
                id="jira-site"
                value={siteChoice}
                onChange={(event) => setSiteChoice(event.target.value)}
              >
                <option value="">Select a site</option>
                {sites.map((site) => (
                  <option value={site.id} key={site.id}>
                    {site.name} — {site.url}
                  </option>
                ))}
              </select>
              {sites.length === 0 ? (
                <p className="form-help">No Jira sites are available to this account.</p>
              ) : null}
            </SetupCard>
          ) : !session.boardId ? (
            <SetupCard
              step="02"
              title="Select your team board"
              description="Sprintline will automatically follow the active sprint on this board."
              action={selectBoard}
              actionLabel="Use this board"
              busy={isSaving}
            >
              <label className="field-label" htmlFor="jira-board">
                Scrum board
              </label>
              <select
                className="form-control"
                id="jira-board"
                value={boardChoice}
                onChange={(event) => setBoardChoice(event.target.value)}
              >
                <option value="">Select a board</option>
                {boards.map((board) => (
                  <option value={board.id} key={board.id}>
                    {board.name} · {capitalize(board.type)}
                  </option>
                ))}
              </select>
              {boards.length === 0 ? (
                <p className="form-help">No Jira boards are available to this account.</p>
              ) : null}
            </SetupCard>
          ) : !session.storyPointFieldId || !session.blockedFieldId || !session.blockedValue ? (
            <SetupCard
              step="03"
              title="Map your team’s Jira fields"
              description="Choose the estimate field and the label or custom field that marks blocked work."
              action={saveSettings}
              actionLabel="Save setup"
              busy={isSaving}
            >
              <div className="form-grid">
                <div>
                  <label className="field-label" htmlFor="story-points">
                    Story-point field
                  </label>
                  <select
                    className="form-control"
                    id="story-points"
                    value={storyPointFieldId}
                    onChange={(event) => setStoryPointFieldId(event.target.value)}
                  >
                    <option value="">Choose a field</option>
                    {fields?.storyPointFields.map((field) => (
                      <option value={field.id} key={field.id}>
                        {field.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="blocked-field">
                    Blocked field
                  </label>
                  <select
                    className="form-control"
                    id="blocked-field"
                    value={blockedFieldId}
                    onChange={(event) => setBlockedFieldId(event.target.value)}
                  >
                    <option value="">Choose a field</option>
                    {fields?.blockedFields.map((field) => (
                      <option value={field.id} key={field.id}>
                        {field.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="blocked-value">
                    Value that means blocked
                  </label>
                  <input
                    className="form-control"
                    id="blocked-value"
                    value={blockedValue}
                    onChange={(event) => setBlockedValue(event.target.value)}
                    placeholder={blockedFieldId === "labels" ? "blocked" : "Yes"}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="stale-days">
                    Stale after business days
                  </label>
                  <input
                    className="form-control"
                    id="stale-days"
                    type="number"
                    min={1}
                    max={30}
                    value={staleDays}
                    onChange={(event) => setStaleDays(Number(event.target.value))}
                  />
                </div>
              </div>
            </SetupCard>
          ) : dashboard?.sprint === null ? (
            <EmptyState
              icon="calendar"
              title="No active sprint on this board"
              description="Sprintline will show the sprint automatically as soon as one is active in Jira."
            />
          ) : dashboard?.sprint && dashboard.metrics ? (
            <SprintDashboard
              data={dashboard}
              goalStatus={goalStatus}
              isSaving={isSaving}
              onGoalStatusChange={saveGoalStatus}
            />
          ) : (
            <EmptyState
              icon="chart"
              title="Sprint data is not available"
              description="Use refresh to retry Jira, or check the error message above."
            />
          )}
        </div>
      </main>
    </div>
  );

}

function SprintDashboard({
  data,
  goalStatus,
  isSaving,
  onGoalStatusChange,
}: {
  data: DashboardResponse;
  goalStatus: string;
  isSaving: boolean;
  onGoalStatusChange: (value: string) => void;
}) {
  const metrics = data.metrics!;
  const sprint = data.sprint!;
  const progress = metrics.completionPercent;
  const blockedCount = data.blockedIssues?.length ?? 0;
  const scope = data.scopeChanges!;

  return (
    <div className="dashboard-stack">
      <section className="metrics-grid" aria-label="Sprint progress metrics">
        <article className="metric-card progress-card">
          <div className="metric-topline">
            <span className="metric-label">Sprint progress</span>
            <span className="metric-icon purple"><Icon name="target" size={18} /></span>
          </div>
          <div className="metric-main">
            <strong>{progress === null ? "—" : `${progress}%`}</strong>
            <span>{metrics.completedPoints} of {metrics.totalPoints} pts complete</span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${progress ?? 0}%` }} />
          </div>
          <div className="metric-foot">
            <span>{metrics.completedIssueCount} issues done</span>
            <span>{metrics.remainingIssueCount} remaining</span>
          </div>
        </article>

        <MetricCard
          label="Remaining work"
          value={`${metrics.remainingPoints}`}
          unit="story points"
          detail={`${metrics.remainingIssueCount} open issues`}
          icon="layers"
          tone="blue"
        />
        <MetricCard
          label="Blocked"
          value={String(blockedCount)}
          unit={blockedCount === 1 ? "issue needs attention" : "issues need attention"}
          detail={blockedCount > 0 ? "Open the issue list below" : "No blocked issues"}
          icon="warning"
          tone={blockedCount > 0 ? "orange" : "green"}
        />
        <MetricCard
          label="Scope movement"
          value={`+${scope.addedIssueCount} / −${scope.removedIssueCount}`}
          unit="issues added / removed"
          detail={`${formatOptionalPoints(scope.addedPoints)} added · ${formatOptionalPoints(scope.removedPoints)} removed`}
          icon="arrows"
          tone="teal"
        />
      </section>

      {data.estimatesMissing ? (
        <div className="notice-banner">
          <Icon name="info" size={17} />
          <span>
            {metrics.missingEstimateCount} issue(s) have no story-point estimate; point totals may be
            lower than the issue count suggests.
          </span>
        </div>
      ) : null}

      <section className="primary-grid">
        <article className="panel burndown-panel">
          <div className="panel-heading">
            <div>
              <div className="title-with-icon">
                <span className="panel-icon chart-icon"><Icon name="chart" size={17} /></span>
                <h2>Burndown trend</h2>
              </div>
              <p>Remaining story points across the sprint</p>
            </div>
            <span className={`source-pill ${data.burndown?.source === "jira" ? "source-live" : ""}`}>
              <span className="source-dot" />
              {data.burndown?.source === "jira" ? "Jira report" : "Snapshot tracking"}
            </span>
          </div>
          <BurndownChart
            points={data.burndown?.points ?? []}
            totalPoints={metrics.totalPoints}
          />
          <div className="chart-legend">
            <span><i className="legend-line actual" />Actual remaining</span>
            <span><i className="legend-line ideal" />Ideal pace</span>
          </div>
          {data.burndown?.notice ? <p className="panel-note">{data.burndown.notice}</p> : null}
        </article>

        <article className="panel goal-panel">
          <div className="panel-heading">
            <div>
              <div className="title-with-icon">
                <span className="panel-icon goal-icon"><Icon name="flag" size={17} /></span>
                <h2>Sprint goal</h2>
              </div>
              <p>Team-owned health check</p>
            </div>
            <span className="goal-sprint-tag">ACTIVE</span>
          </div>
          <div className="goal-copy">
            {sprint.goal ? (
              <p>“{sprint.goal}”</p>
            ) : (
              <p className="muted-copy">No sprint goal has been added in Jira.</p>
            )}
          </div>
          <label className="field-label" htmlFor="goal-status">
            How is the goal tracking?
          </label>
          <select
            className="form-control goal-select"
            id="goal-status"
            value={goalStatus}
            disabled={isSaving}
            onChange={(event) => onGoalStatusChange(event.target.value)}
          >
            <option value="">Set a status</option>
            <option value="on-track">On track</option>
            <option value="at-risk">At risk</option>
            <option value="achieved">Achieved</option>
          </select>
          <p className="panel-note">This status is shared with the team and does not change Jira issues.</p>
        </article>
      </section>

      <section className="secondary-grid">
        <article className="panel scope-panel">
          <div className="panel-heading">
            <div>
              <div className="title-with-icon">
                <span className="panel-icon scope-icon"><Icon name="arrows" size={17} /></span>
                <h2>Scope movement</h2>
              </div>
              <p>Changes to the sprint after it started</p>
            </div>
            <span className="small-source">{scope.source === "jira" ? "Jira data" : "Snapshot fallback"}</span>
          </div>
          <div className="scope-columns">
            <div className="scope-stat added">
              <span>Added to sprint</span>
              <strong>+{scope.addedIssueCount}</strong>
              <small>{formatOptionalPoints(scope.addedPoints)}</small>
            </div>
            <div className="scope-divider" />
            <div className="scope-stat removed">
              <span>Removed from sprint</span>
              <strong>−{scope.removedIssueCount}</strong>
              <small>{formatOptionalPoints(scope.removedPoints)}</small>
            </div>
          </div>
          {scope.trackedSince ? (
            <p className="panel-note">
              {scope.source === "jira" ? "Sprint started" : "Snapshot tracking began"}{" "}
              {new Date(scope.trackedSince).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })}
            </p>
          ) : null}
          {scope.notice ? <p className="panel-note">{scope.notice}</p> : null}
        </article>

        <article className="panel workload-panel" id="team">
          <div className="panel-heading">
            <div>
              <div className="title-with-icon">
                <span className="panel-icon team-icon"><Icon name="users" size={17} /></span>
                <h2>Remaining by assignee</h2>
              </div>
              <p>Open work only · not a performance ranking</p>
            </div>
            <span className="small-source">{data.workload?.length ?? 0} people</span>
          </div>
          <WorkloadList workload={data.workload ?? []} />
        </article>
      </section>

      <section className="issue-section" id="issues">
        <div className="section-heading">
          <div>
            <p className="eyebrow">ACTION NEEDED</p>
            <h2>Issue health</h2>
          </div>
          <span className="section-caption">
            {data.issueCount ?? 0} sprint issues · links open in Jira
          </span>
        </div>
        <div className="issue-grid">
          <IssuePanel
            title="Blocked work"
            description="Issues matching your board’s blocked-field rule"
            issues={data.blockedIssues ?? []}
            kind="blocked"
          />
          <IssuePanel
            title="Aging issues"
            description={`Not updated for ${data.staleAfterBusinessDays ?? 3} or more business days`}
            issues={data.staleIssues ?? []}
            kind="stale"
          />
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  label,
  value,
  unit,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  unit: string;
  detail: string;
  icon: IconName;
  tone: string;
}) {
  return (
    <article className="metric-card">
      <div className="metric-topline">
        <span className="metric-label">{label}</span>
        <span className={`metric-icon ${tone}`}><Icon name={icon} size={18} /></span>
      </div>
      <div className="metric-main">
        <strong className={value.length > 10 ? "compact-value" : ""}>{value}</strong>
        <span>{unit}</span>
      </div>
      <div className="metric-foot single-detail">{detail}</div>
    </article>
  );
}

function BurndownChart({
  points,
  totalPoints,
}: {
  points: Array<{ date: string; remainingPoints: number; completedPoints: number }>;
  totalPoints: number;
}) {
  const width = 620;
  const height = 220;
  const left = 42;
  const right = 12;
  const top = 14;
  const bottom = 28;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const maxValue = Math.max(totalPoints, ...points.map((point) => point.remainingPoints), 1);
  const actualPoints = points.map((point, index) => {
    const x = left + (points.length <= 1 ? chartWidth / 2 : (index / (points.length - 1)) * chartWidth);
    const y = top + chartHeight - (point.remainingPoints / maxValue) * chartHeight;
    return `${x},${y}`;
  });
  const idealPoints =
    points.length > 1
      ? `${left},${top} ${left + chartWidth},${top + chartHeight}`
      : `${left},${top} ${left + chartWidth},${top + chartHeight}`;
  const yLabels = [maxValue, Math.round(maxValue / 2), 0];

  return (
    <div className="chart-wrap">
      {points.length < 2 ? (
        <div className="chart-empty">
          <span className="chart-empty-icon"><Icon name="chart" size={22} /></span>
          <strong>Building your sprint trend</strong>
          <span>More daily data points will appear as the sprint progresses.</span>
        </div>
      ) : null}
      <svg
        className="burndown-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Burndown chart showing remaining story points"
      >
        {yLabels.map((label, index) => {
          const y = top + (chartHeight / 2) * index;
          return (
            <g key={`${label}-${index}`}>
              <line x1={left} x2={width - right} y1={y} y2={y} className="chart-gridline" />
              <text x={left - 10} y={y + 4} textAnchor="end" className="chart-axis-label">
                {label}
              </text>
            </g>
          );
        })}
        <polyline points={idealPoints} className="chart-ideal-line" />
        {actualPoints.length > 0 ? (
          <polyline points={actualPoints.join(" ")} className="chart-actual-line" />
        ) : null}
        {actualPoints.map((point, index) => {
          const [cx, cy] = point.split(",");
          return <circle key={index} cx={cx} cy={cy} r="4" className="chart-point" />;
        })}
        {points.length > 0 ? (
          <>
            <text x={left} y={height - 5} className="chart-axis-label">
              {shortDate(points[0].date)}
            </text>
            <text x={width - right} y={height - 5} textAnchor="end" className="chart-axis-label">
              {shortDate(points[points.length - 1].date)}
            </text>
          </>
        ) : null}
      </svg>
    </div>
  );
}

function WorkloadList({ workload }: { workload: AssigneeWorkload[] }) {
  if (workload.length === 0) {
    return <EmptyInline>No open work is assigned in this sprint.</EmptyInline>;
  }
  const maxPoints = Math.max(...workload.map((person) => person.remainingPoints), 1);
  return (
    <div className="workload-list">
      {workload.map((person) => (
        <div className="workload-row" key={person.id}>
          <div className="assignee-cell">
            {person.avatarUrl ? (
              // Jira avatar URLs are returned for the signed-in user’s permitted issues.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={person.avatarUrl} alt="" className="assignee-avatar" />
            ) : (
              <span className="assignee-avatar avatar-fallback">{initials(person.name)}</span>
            )}
            <span className="assignee-name">{person.name}</span>
          </div>
          <div className="workload-track">
            <span style={{ width: `${Math.max(4, (person.remainingPoints / maxPoints) * 100)}%` }} />
          </div>
          <div className="workload-value">
            <strong>{person.remainingPoints}</strong>
            <small>{person.issueCount} issues</small>
          </div>
        </div>
      ))}
    </div>
  );
}

function IssuePanel({
  title,
  description,
  issues,
  kind,
}: {
  title: string;
  description: string;
  issues: NormalizedIssue[];
  kind: "blocked" | "stale";
}) {
  return (
    <article className="panel issue-panel">
      <div className="panel-heading">
        <div>
          <div className="title-with-icon">
            <span className={`panel-icon ${kind === "blocked" ? "blocked-icon" : "stale-icon"}`}>
              <Icon name={kind === "blocked" ? "warning" : "clock"} size={17} />
            </span>
            <h3>{title}</h3>
            <span className={`issue-count ${kind}`}>{issues.length}</span>
          </div>
          <p>{description}</p>
        </div>
      </div>
      {issues.length === 0 ? (
        <EmptyInline>{kind === "blocked" ? "Nothing blocked right now." : "No aging issues found."}</EmptyInline>
      ) : (
        <div className="issue-list">
          {issues.slice(0, 6).map((issue) => (
            <a
              className="issue-row"
              href={issue.url}
              target="_blank"
              rel="noreferrer"
              key={issue.id}
            >
              <span className={`issue-indicator ${kind}`} />
              <span className="issue-main">
                <span className="issue-key">{issue.key}</span>
                <span className="issue-summary">{issue.summary}</span>
                <span className="issue-meta">
                  {issue.assignee?.name ?? "Unassigned"} · {issue.status}
                </span>
              </span>
              <span className="issue-points">
                {issue.points === null ? "—" : `${issue.points} pts`}
                <Icon name="external" size={14} />
              </span>
            </a>
          ))}
          {issues.length > 6 ? (
            <p className="overflow-note">Showing 6 of {issues.length} matching issues.</p>
          ) : null}
        </div>
      )}
    </article>
  );
}

function SetupCard({
  step,
  title,
  description,
  children,
  action,
  actionLabel,
  busy,
}: {
  step: string;
  title: string;
  description: string;
  children: React.ReactNode;
  action: (event: React.FormEvent<HTMLFormElement>) => void;
  actionLabel: string;
  busy: boolean;
}) {
  return (
    <section className="setup-card">
      <div className="setup-step">{step}</div>
      <div className="setup-heading">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <form className="setup-form" onSubmit={action}>
        {children}
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? "Saving…" : actionLabel}
          <Icon name="arrow" size={16} />
        </button>
      </form>
    </section>
  );
}

function ConnectState({ oauthConfigured }: { oauthConfigured: boolean }) {
  return (
    <section className="connect-card">
      <div className="connect-visual">
        <div className="connect-orbit orbit-one" />
        <div className="connect-orbit orbit-two" />
        <div className="connect-logo"><Icon name="pulse" size={30} /></div>
        <span className="orbit-dot dot-one" />
        <span className="orbit-dot dot-two" />
        <span className="orbit-dot dot-three" />
      </div>
      <div className="connect-copy">
        <p className="eyebrow">YOUR TEAM’S SPRINT, AT A GLANCE</p>
        <h2>Bring your Jira sprint into focus.</h2>
        <p>
          See what’s on track, what changed, and where the team needs a hand — using your own
          Jira permissions.
        </p>
        {oauthConfigured ? (
          <a className="button button-primary connect-button" href="/api/auth/login">
            Connect Jira
            <Icon name="arrow" size={16} />
          </a>
        ) : (
          <div className="config-inline">
            <Icon name="info" size={17} />
            <span>
              Jira OAuth is not configured yet. Add the server-side settings from the project
              setup guide before connecting.
            </span>
          </div>
        )}
        <div className="connect-footnote">
          <Icon name="lock" size={14} />
          <span>Read-only access · your Jira permissions are enforced</span>
        </div>
      </div>
    </section>
  );
}

function ConfigurationState() {
  return (
    <EmptyState
      icon="lock"
      title="Finish server setup"
      description="Set SESSION_PASSWORD and the Atlassian OAuth environment variables, then restart the app. See the project README for the full setup steps."
    />
  );
}

function EmptyState({
  icon,
  title,
  description,
}: {
  icon: IconName;
  title: string;
  description: string;
}) {
  return (
    <section className="empty-state-card">
      <span className="empty-state-icon"><Icon name={icon} size={22} /></span>
      <h2>{title}</h2>
      <p>{description}</p>
    </section>
  );
}

function EmptyInline({ children }: { children: React.ReactNode }) {
  return <div className="empty-inline">{children}</div>;
}

function ErrorBanner({ error }: { error: RequestError }) {
  const needsLogin = error.code === "reauth_required" || error.code === "not_authenticated";
  return (
    <div className="error-banner" role="alert">
      <Icon name="warning" size={17} />
      <span>{error.message}</span>
      {needsLogin ? (
        <a href="/api/auth/login" className="error-action">Reconnect</a>
      ) : null}
    </div>
  );
}

function LoadingState() {
  return (
    <div className="loading-state">
      <span className="loading-spinner" />
      <span>Preparing your sprint workspace…</span>
    </div>
  );
}

type IconName =
  | "pulse"
  | "chevron"
  | "grid"
  | "list"
  | "users"
  | "lock"
  | "logout"
  | "refresh"
  | "target"
  | "layers"
  | "warning"
  | "arrows"
  | "chart"
  | "flag"
  | "clock"
  | "external"
  | "arrow"
  | "calendar"
  | "sparkle"
  | "info";

function Icon({
  name,
  size = 18,
  className,
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "pulse":
      return <svg {...common}><path d="M3 12h4l3-8 4 16 3-8h4" /></svg>;
    case "chevron":
      return <svg {...common}><path d="m9 18 6-6-6-6" /></svg>;
    case "grid":
      return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case "list":
      return <svg {...common}><path d="M9 6h11M9 12h11M9 18h11" /><path d="M4 6h.01M4 12h.01M4 18h.01" /></svg>;
    case "users":
      return <svg {...common}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>;
    case "lock":
      return <svg {...common}><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg>;
    case "logout":
      return <svg {...common}><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></svg>;
    case "refresh":
      return <svg {...common}><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2" /></svg>;
    case "target":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></svg>;
    case "layers":
      return <svg {...common}><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5M3 16l9 5 9-5" /></svg>;
    case "warning":
      return <svg {...common}><path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></svg>;
    case "arrows":
      return <svg {...common}><path d="M7 7h14l-3-3M17 17H3l3 3M21 7l-4 4M3 17l4-4" /></svg>;
    case "chart":
      return <svg {...common}><path d="M3 3v18h18" /><path d="m7 14 4-4 4 3 6-7" /></svg>;
    case "flag":
      return <svg {...common}><path d="M5 21V5m0 0c5-4 9 4 14 0v10c-5 4-9-4-14 0" /></svg>;
    case "clock":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
    case "external":
      return <svg {...common}><path d="M14 3h7v7M10 14 21 3" /><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>;
    case "arrow":
      return <svg {...common}><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
    case "calendar":
      return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></svg>;
    case "sparkle":
      return <svg {...common}><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></svg>;
    case "info":
      return <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>;
  }
}

function toRequestError(error: unknown) {
  return error instanceof RequestError
    ? error
    : new RequestError("The dashboard couldn’t complete the request. Try refreshing.", "request_failed");
}

function authErrorMessage(code: string) {
  if (code === "access_denied") return "Jira access was not approved.";
  if (code === "invalid_oauth_state") return "The Jira sign-in session expired. Please try again.";
  if (code === "oauth_exchange_failed") return "Jira sign-in failed. Check the configured OAuth callback URL.";
  return "Jira sign-in could not be completed. Please try again.";
}

function formatTime(date: Date) {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatDateRange(start: string | null, end: string | null) {
  if (!start || !end) return "Active sprint";
  return `${shortDate(start)} – ${shortDate(end)}`;
}

function shortDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatOptionalPoints(value: number | null) {
  return value === null ? "Points unavailable" : `${value} pts`;
}

function capitalize(value: string) {
  return value ? value[0].toLocaleUpperCase() + value.slice(1) : value;
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toLocaleUpperCase())
    .join("");
}
