import type {
  CaReviewStatus,
  CreateApiTokenInput,
  CreateReviewActionInput,
  DeploymentEnvironment,
  DeploymentStatus,
  GlobalRole,
  IngestStorySpecInput,
  LifecycleStatus,
  ListRecordsQueryInput,
  OriginEnvironment,
  ProjectRole,
  PrState,
  RecordReviewStatus,
  RecordType,
  ReviewAction,
  ReviewAuthorRole,
  StoryStatus,
  UpdateNotificationPrefsInput,
} from '@contextia/shared';

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && unauthorizedHandler && !path.startsWith('/api/v1/auth/login')) {
    unauthorizedHandler();
  }

  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } | null = null;
    try {
      payload = (await res.json()) as {
        error?: { code?: string; message?: string; details?: unknown };
      };
    } catch {
      // Non-JSON error body
    }

    throw new ApiClientError(
      res.status,
      payload?.error?.code ?? 'HTTP_ERROR',
      payload?.error?.message ?? `Error HTTP ${res.status}`,
      payload?.error?.details,
    );
  }

  return (await res.json()) as T;
}

export interface NotificationPrefs {
  email_on_deviation: boolean;
  email_on_release_alert: boolean;
}

export interface MeProjectMembership {
  projectId: string;
  slug: string;
  name: string;
  role: ProjectRole;
}

export interface MeResponse {
  user: {
    id: string;
    name: string;
    email: string;
    globalRole: GlobalRole;
    authMethod: 'session' | 'token';
    notificationPrefs: NotificationPrefs;
  };
  projects: MeProjectMembership[];
}

export interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ProjectListItem {
  id: string;
  slug: string;
  name: string;
  githubRepo: string | null;
  branchEnvMap: Record<string, DeploymentEnvironment>;
  role: ProjectRole;
  createdAt: string;
}

export interface StoryListItem {
  id: string;
  code: string;
  title: string;
  status: StoryStatus;
  externalId: string | null;
  externalUrl: string | null;
  caCounts: Record<string, number>;
  updatedAt: string;
}

export interface RecordEvidence {
  evidence_type: string;
  reference_value: string;
  line_range: string | null;
  note?: string | null;
}

export interface RecordDeployment {
  environment: DeploymentEnvironment | string;
  deployment_status: DeploymentStatus | string;
  commit_sha: string;
  pr_number: number | null;
  git_branch?: string;
  git_tag?: string | null;
  deployed_at?: string;
}

export interface RecordPullRequest {
  pr_number: number;
  pr_url: string;
  pr_state: PrState | string;
  base_branch: string | null;
}

export interface RecordReviewComment {
  feedback_code: string;
  author_name: string | null;
  author_role: ReviewAuthorRole | string;
  action: ReviewAction | string;
  comment: string;
  is_resolved: boolean;
  resolution_note: string | null;
  created_at: string;
}

export interface EnrichedRecord {
  id: string;
  record_code: string;
  story_code: string;
  ca_code: string | null;
  ca_original_text: string | null;
  record_type: RecordType;
  origin_environment: OriginEnvironment;
  module_name: string;
  summary: string;
  expected_behavior: string | null;
  actual_behavior: string;
  rationale: string;
  env_conditions: Record<string, unknown> | null;
  lifecycle_status: LifecycleStatus;
  review_status: RecordReviewStatus;
  has_release_risk: boolean;
  author_name: string | null;
  agent_identifier: string | null;
  deployments: RecordDeployment[];
  evidences: RecordEvidence[];
  pull_requests: RecordPullRequest[];
  review_comments: RecordReviewComment[];
  created_at: string;
}

export interface StoryContextResponse {
  project_slug: string;
  story: {
    code: string;
    title: string;
    description: string;
    technical_notes: string | null;
    external_id: string | null;
    external_url: string | null;
    status: StoryStatus;
    updated_at: string;
  };
  ca_items: Array<{
    ca_code: string;
    original_text: string;
    review_status: CaReviewStatus;
    updated_at: string;
  }>;
  records: Array<{
    record_code: string;
    ca_code: string | null;
    record_type: RecordType;
    origin_environment: OriginEnvironment;
    module_name: string;
    lifecycle_status: LifecycleStatus;
    review_status: RecordReviewStatus;
    summary: string;
    expected_behavior: string | null;
    actual_behavior: string;
    rationale: string;
    env_conditions: Record<string, unknown> | null;
    agent_identifier: string | null;
    deployments: RecordDeployment[];
    evidences: RecordEvidence[];
    pull_requests: RecordPullRequest[];
    created_at: string;
  }>;
}

export const api = {
  getMe: () => apiFetch<MeResponse>('/api/v1/auth/me'),

  login: (email: string, password: string) =>
    apiFetch<{ user: { id: string; name: string; email: string; globalRole: GlobalRole } }>(
      '/api/v1/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
    ),

  logout: () => apiFetch<{ ok: boolean }>('/api/v1/auth/logout', { method: 'POST' }),

  updateNotificationPrefs: (prefs: UpdateNotificationPrefsInput) =>
    apiFetch<{ notificationPrefs: NotificationPrefs }>('/api/v1/auth/me/notifications', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    }),

  listTokens: () => apiFetch<{ tokens: ApiTokenItem[] }>('/api/v1/tokens'),

  createToken: (input: CreateApiTokenInput) =>
    apiFetch<{ token: ApiTokenItem; plain_token: string }>('/api/v1/tokens', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  revokeToken: (id: string) =>
    apiFetch<{ ok: boolean; id: string; revokedAt: string }>(`/api/v1/tokens/${id}`, {
      method: 'DELETE',
    }),

  listProjects: () => apiFetch<{ projects: ProjectListItem[] }>('/api/v1/projects'),

  listStories: (projectSlug: string) =>
    apiFetch<{ stories: StoryListItem[] }>(
      `/api/v1/projects/${encodeURIComponent(projectSlug)}/stories`,
    ),

  getStoryContext: (
    projectSlug: string,
    storyCode: string,
    params?: { environment?: DeploymentEnvironment; include_superseded?: boolean },
  ) => {
    const qs = new URLSearchParams();
    if (params?.environment) qs.set('environment', params.environment);
    if (params?.include_superseded) qs.set('include_superseded', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<StoryContextResponse>(
      `/api/v1/projects/${encodeURIComponent(projectSlug)}/stories/${encodeURIComponent(storyCode)}${suffix}`,
    );
  },

  ingestStorySpec: (projectSlug: string, input: Omit<IngestStorySpecInput, 'project_slug'>) =>
    apiFetch<{ story_code: string; status: StoryStatus; ca_count: number; created: boolean }>(
      `/api/v1/projects/${encodeURIComponent(projectSlug)}/stories/ingest`,
      {
        method: 'POST',
        body: JSON.stringify({ ...input, project_slug: projectSlug }),
      },
    ),

  listRecords: (projectSlug: string, query: Partial<ListRecordsQueryInput> = {}) => {
    const qs = new URLSearchParams();
    if (query.review_status) qs.set('review_status', query.review_status);
    if (query.record_type) qs.set('record_type', query.record_type);
    if (query.story_code) qs.set('story_code', query.story_code);
    if (query.environment) qs.set('environment', query.environment);
    if (query.q) qs.set('q', query.q);
    if (query.include_superseded) qs.set('include_superseded', 'true');
    if (query.limit) qs.set('limit', String(query.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiFetch<{ records: EnrichedRecord[] }>(
      `/api/v1/projects/${encodeURIComponent(projectSlug)}/records${suffix}`,
    );
  },

  createReviewAction: (
    projectSlug: string,
    recordCode: string,
    input: CreateReviewActionInput,
  ) =>
    apiFetch<{
      feedback_code: string;
      record_code: string;
      action: ReviewAction;
      review_status: RecordReviewStatus;
      is_resolved: boolean;
    }>(
      `/api/v1/projects/${encodeURIComponent(projectSlug)}/records/${encodeURIComponent(recordCode)}/reviews`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    ),
};
