import {
  CA_REVIEW_STATUSES,
  DEPLOYMENT_ENVIRONMENTS,
  DEPLOYMENT_STATUSES,
  EVIDENCE_TYPES,
  GLOBAL_ROLES,
  LIFECYCLE_STATUSES,
  NOTIFICATION_STATUSES,
  ORIGIN_ENVIRONMENTS,
  PR_LINKED_BY,
  PR_STATES,
  PROJECT_ROLES,
  RECORD_REVIEW_STATUSES,
  RECORD_TYPES,
  REVIEW_ACTIONS,
  REVIEW_AUTHOR_ROLES,
  STORY_STATUSES,
  WEBHOOK_STATUSES,
  type DeploymentEnvironment,
} from '@contextia/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  },
});

// PostgreSQL Enums
export const globalRoleEnum = pgEnum('global_role', GLOBAL_ROLES);
export const projectRoleEnum = pgEnum('project_role', PROJECT_ROLES);
export const storyStatusEnum = pgEnum('story_status', STORY_STATUSES);
export const caReviewStatusEnum = pgEnum('ca_review_status', CA_REVIEW_STATUSES);
export const recordTypeEnum = pgEnum('record_type', RECORD_TYPES);
export const originEnvironmentEnum = pgEnum('origin_environment', ORIGIN_ENVIRONMENTS);
export const deploymentEnvironmentEnum = pgEnum('deployment_environment', DEPLOYMENT_ENVIRONMENTS);
export const lifecycleStatusEnum = pgEnum('lifecycle_status', LIFECYCLE_STATUSES);
export const recordReviewStatusEnum = pgEnum('record_review_status', RECORD_REVIEW_STATUSES);
export const evidenceTypeEnum = pgEnum('evidence_type', EVIDENCE_TYPES);
export const prStateEnum = pgEnum('pr_state', PR_STATES);
export const prLinkedByEnum = pgEnum('pr_linked_by', PR_LINKED_BY);
export const deploymentStatusEnum = pgEnum('deployment_status', DEPLOYMENT_STATUSES);
export const reviewAuthorRoleEnum = pgEnum('review_author_role', REVIEW_AUTHOR_ROLES);
export const reviewActionEnum = pgEnum('review_action', REVIEW_ACTIONS);
export const webhookStatusEnum = pgEnum('webhook_status', WEBHOOK_STATUSES);
export const notificationStatusEnum = pgEnum('notification_status', NOTIFICATION_STATUSES);

// 1. projects
export const projects = pgTable('projects', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  githubRepo: varchar('github_repo', { length: 255 }),
  githubWebhookSecretEnc: varchar('github_webhook_secret_enc', { length: 512 }),
  branchEnvMap: jsonb('branch_env_map')
    .$type<Record<string, DeploymentEnvironment>>()
    .notNull()
    .default({ develop: 'dev', staging: 'qa', main: 'prod' }),
  nextRecordSeq: integer('next_record_seq').notNull().default(1),
  nextFeedbackSeq: integer('next_feedback_seq').notNull().default(1),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 2. users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 120 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }),
  globalRole: globalRoleEnum('global_role').notNull().default('member'),
  notificationPrefs: jsonb('notification_prefs')
    .$type<{ email_on_deviation?: boolean; email_on_release_alert?: boolean }>()
    .notNull()
    .default({ email_on_deviation: true, email_on_release_alert: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 3. project_members
export const projectMembers = pgTable(
  'project_members',
  {
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: projectRoleEnum('role').notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] })],
);

// 4. api_tokens
export const apiTokens = pgTable('api_tokens', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 100 }).notNull(),
  tokenPrefix: varchar('token_prefix', { length: 16 }).notNull(),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  scopes: text('scopes')
    .array()
    .notNull()
    .default(sql`ARRAY['mcp:read', 'mcp:write']::text[]`),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 5. stories
export const stories = pgTable(
  'stories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    code: varchar('code', { length: 64 }).notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description').notNull(),
    technicalNotes: text('technical_notes'),
    externalId: varchar('external_id', { length: 120 }),
    externalUrl: varchar('external_url', { length: 500 }),
    status: storyStatusEnum('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('stories_project_code_uq').on(t.projectId, t.code)],
);

// 6. ca_items
export const caItems = pgTable(
  'ca_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    caCode: varchar('ca_code', { length: 32 }).notNull(),
    originalText: text('original_text').notNull(),
    reviewStatus: caReviewStatusEnum('review_status').notNull().default('pending'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('ca_items_story_ca_code_uq').on(t.storyId, t.caCode)],
);

// 7. context_records
export const contextRecords = pgTable(
  'context_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    seqNumber: integer('seq_number').notNull(),
    storyId: uuid('story_id')
      .notNull()
      .references(() => stories.id, { onDelete: 'cascade' }),
    caId: uuid('ca_id').references(() => caItems.id, { onDelete: 'set null' }),
    recordType: recordTypeEnum('record_type').notNull(),
    originEnvironment: originEnvironmentEnum('origin_environment').notNull(),
    moduleName: varchar('module_name', { length: 120 }).notNull(),
    summary: text('summary').notNull(),
    expectedBehavior: text('expected_behavior'),
    actualBehavior: text('actual_behavior').notNull(),
    rationale: text('rationale').notNull(),
    envConditions: jsonb('env_conditions').$type<Record<string, unknown>>(),
    lifecycleStatus: lifecycleStatusEnum('lifecycle_status').notNull().default('active'),
    supersededBy: uuid('superseded_by').references((): AnyPgColumn => contextRecords.id, {
      onDelete: 'set null',
    }),
    reviewStatus: recordReviewStatusEnum('review_status').notNull(),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    agentIdentifier: varchar('agent_identifier', { length: 100 }),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      sql`setweight(to_tsvector('simple', coalesce(module_name, '') || ' ' || coalesce(summary, '')), 'A') || setweight(to_tsvector('spanish', coalesce(summary, '') || ' ' || coalesce(expected_behavior, '') || ' ' || coalesce(actual_behavior, '')), 'B') || setweight(to_tsvector('spanish', coalesce(rationale, '')), 'C')`,
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('context_records_project_seq_uq').on(t.projectId, t.seqNumber),
    index('context_records_search_vector_gin').using('gin', t.searchVector),
    index('context_records_story_lifecycle_idx').on(t.storyId, t.lifecycleStatus),
    index('context_records_project_review_idx').on(t.projectId, t.reviewStatus),
  ],
);

// 8. evidence_links
export const evidenceLinks = pgTable('evidence_links', {
  id: uuid('id').defaultRandom().primaryKey(),
  recordId: uuid('record_id')
    .notNull()
    .references(() => contextRecords.id, { onDelete: 'cascade' }),
  evidenceType: evidenceTypeEnum('evidence_type').notNull(),
  referenceValue: varchar('reference_value', { length: 500 }).notNull(),
  lineRange: varchar('line_range', { length: 64 }),
  note: text('note'),
});

// 9. record_pull_requests
export const recordPullRequests = pgTable(
  'record_pull_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recordId: uuid('record_id')
      .notNull()
      .references(() => contextRecords.id, { onDelete: 'cascade' }),
    repoFullName: varchar('repo_full_name', { length: 255 }).notNull(),
    prNumber: integer('pr_number').notNull(),
    prUrl: varchar('pr_url', { length: 500 }).notNull(),
    headBranch: varchar('head_branch', { length: 255 }),
    baseBranch: varchar('base_branch', { length: 255 }),
    prState: prStateEnum('pr_state').notNull().default('open'),
    mergeCommitSha: varchar('merge_commit_sha', { length: 64 }),
    linkedBy: prLinkedByEnum('linked_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('record_pull_requests_uq').on(t.recordId, t.repoFullName, t.prNumber)],
);

// 10. record_deployments
export const recordDeployments = pgTable(
  'record_deployments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    recordId: uuid('record_id')
      .notNull()
      .references(() => contextRecords.id, { onDelete: 'cascade' }),
    environment: deploymentEnvironmentEnum('environment').notNull(),
    gitBranch: varchar('git_branch', { length: 255 }).notNull(),
    gitTag: varchar('git_tag', { length: 120 }),
    commitSha: varchar('commit_sha', { length: 64 }).notNull(),
    prNumber: integer('pr_number'),
    deploymentStatus: deploymentStatusEnum('deployment_status').notNull().default('active'),
    deployedAt: timestamp('deployed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('record_deployments_rec_env_sha_uq').on(t.recordId, t.environment, t.commitSha),
    index('record_deployments_env_status_idx').on(t.environment, t.deploymentStatus),
  ],
);

// 11. review_comments
export const reviewComments = pgTable(
  'review_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    seqNumber: integer('seq_number').notNull(),
    recordId: uuid('record_id')
      .notNull()
      .references(() => contextRecords.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    authorRole: reviewAuthorRoleEnum('author_role').notNull(),
    action: reviewActionEnum('action').notNull(),
    comment: text('comment').notNull(),
    isResolved: boolean('is_resolved').notNull().default(false),
    resolvedByRecordId: uuid('resolved_by_record_id').references(() => contextRecords.id, {
      onDelete: 'set null',
    }),
    resolutionNote: text('resolution_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('review_comments_project_seq_uq').on(t.projectId, t.seqNumber),
    index('review_comments_unresolved_idx').on(t.projectId, t.isResolved),
  ],
);

// 12. webhook_events
export const webhookEvents = pgTable('webhook_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  deliveryId: varchar('delivery_id', { length: 128 }).notNull().unique(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  status: webhookStatusEnum('status').notNull(),
  summary: text('summary').notNull(),
  receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
});

// 13. notification_logs
export const notificationLogs = pgTable('notification_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
  recipientEmail: varchar('recipient_email', { length: 255 }).notNull(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  referenceCode: varchar('reference_code', { length: 32 }),
  status: notificationStatusEnum('status').notNull(),
  errorMessage: text('error_message'),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
});
