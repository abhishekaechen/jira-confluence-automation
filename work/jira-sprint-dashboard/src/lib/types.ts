import type { IronSession } from "iron-session";

export interface JiraSite {
  id: string;
  name: string;
  url: string;
}

export interface JiraBoard {
  id: number;
  name: string;
  type: string;
  location?: {
    projectKey?: string;
    projectName?: string;
  };
}

export interface JiraField {
  id: string;
  name: string;
  custom?: boolean;
  schema?: {
    type?: string;
    custom?: string;
  };
}

export interface JiraSprint {
  id: number;
  name: string;
  state: "active" | "closed" | "future";
  startDate?: string;
  endDate?: string;
  goal?: string;
}

export interface JiraIssue {
  id: string;
  key: string;
  self?: string;
  fields: Record<string, unknown> & {
    summary?: string;
    status?: {
      name?: string;
      statusCategory?: {
        key?: string;
      };
    };
    assignee?: {
      accountId?: string;
      displayName?: string;
      avatarUrls?: Record<string, string>;
    } | null;
    labels?: string[];
    created?: string;
    updated?: string;
  };
}

export interface DashboardSessionData {
  oauthState?: string;
  oauthStateIssuedAt?: number;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  cloudId?: string;
  siteUrl?: string;
  accountId?: string;
  boardId?: number;
  storyPointFieldId?: string;
  blockedFieldId?: string;
  blockedValue?: string;
  staleAfterBusinessDays?: number;
}

export type DashboardSession = IronSession<DashboardSessionData>;

export interface NormalizedIssue {
  id: string;
  key: string;
  summary: string;
  url: string;
  status: string;
  statusCategory: string;
  points: number | null;
  assignee: {
    accountId: string;
    name: string;
    avatarUrl?: string;
  } | null;
  labels: string[];
  updatedAt: string | null;
  isBlocked: boolean;
  isDone: boolean;
  isStale: boolean;
}

export interface BurndownPoint {
  date: string;
  remainingPoints: number;
  completedPoints: number;
}

