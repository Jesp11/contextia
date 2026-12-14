export const GLOBAL_ROLES = ['admin', 'member'] as const;
export type GlobalRole = (typeof GLOBAL_ROLES)[number];

export const PROJECT_ROLES = ['po', 'tech_lead', 'dev', 'viewer'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const STORY_STATUSES = ['open', 'in_progress', 'in_review', 'completed'] as const;
export type StoryStatus = (typeof STORY_STATUSES)[number];

export const CA_REVIEW_STATUSES = [
  'pending',
  'implemented_as_spec',
  'deviated_pending',
  'deviated_approved',
  'changes_requested',
  'rejected',
] as const;
export type CaReviewStatus = (typeof CA_REVIEW_STATUSES)[number];

export const RECORD_TYPES = [
  'implementation',
  'deviation',
  'review_finding',
  'architectural_decision',
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const ORIGIN_ENVIRONMENTS = ['local', 'dev', 'qa', 'staging', 'prod'] as const;
export type OriginEnvironment = (typeof ORIGIN_ENVIRONMENTS)[number];

export const DEPLOYMENT_ENVIRONMENTS = ['dev', 'qa', 'staging', 'prod'] as const;
export type DeploymentEnvironment = (typeof DEPLOYMENT_ENVIRONMENTS)[number];

export const LIFECYCLE_STATUSES = ['active', 'superseded', 'reverted'] as const;
export type LifecycleStatus = (typeof LIFECYCLE_STATUSES)[number];

export const RECORD_REVIEW_STATUSES = [
  'not_required',
  'pending_review',
  'approved',
  'changes_requested',
  'rejected',
] as const;
export type RecordReviewStatus = (typeof RECORD_REVIEW_STATUSES)[number];

export const EVIDENCE_TYPES = [
  'file',
  'function',
  'commit',
  'pr',
  'test',
  'migration',
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const PR_STATES = ['open', 'merged', 'closed'] as const;
export type PrState = (typeof PR_STATES)[number];

export const PR_LINKED_BY = ['mcp', 'pr_body', 'branch_inference'] as const;
export type PrLinkedBy = (typeof PR_LINKED_BY)[number];

export const DEPLOYMENT_STATUSES = [
  'pending',
  'active',
  'rolled_back',
  'superseded',
] as const;
export type DeploymentStatus = (typeof DEPLOYMENT_STATUSES)[number];

export const REVIEW_AUTHOR_ROLES = ['po', 'tech_lead', 'dev', 'agent'] as const;
export type ReviewAuthorRole = (typeof REVIEW_AUTHOR_ROLES)[number];

export const REVIEW_ACTIONS = [
  'approve',
  'approve_with_notes',
  'request_changes',
  'reject',
  'reply',
] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

export const WEBHOOK_STATUSES = ['processed', 'ignored', 'failed'] as const;
export type WebhookStatus = (typeof WEBHOOK_STATUSES)[number];

export const NOTIFICATION_STATUSES = ['sent', 'failed'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];
