import {
  type DeploymentEnvironment,
  formatFeedbackCode,
  formatRecordCode,
  type ListRecordsQueryInput,
  parseRecordCode,
  type RecordContextEventInput,
  type RecordReviewStatus,
  type SearchContextHistoryInput,
} from '@contextia/shared';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { type AuthUser, resolveProjectAccess } from '../auth/guards.js';
import { config } from '../config.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { badRequest, notFound } from '../errors.js';
import type { NotificationProvider } from '../notifications/provider.js';
import { renderDeviationPendingEmail } from '../notifications/templates.js';

const RELEASE_PROTECTED_ENVS = new Set<DeploymentEnvironment>(['qa', 'staging', 'prod']);
const UNAPPROVED_REVIEW_STATUSES = new Set<RecordReviewStatus>([
  'pending_review',
  'changes_requested',
  'rejected',
]);

/** Returns true if an unapproved record already touches a protected release branch or environment. */
export function computeReleaseRisk(params: {
  reviewStatus: RecordReviewStatus;
  branchEnvMap: Record<string, DeploymentEnvironment>;
  pullRequests: Array<{ pr_state: string; base_branch: string | null }>;
  deployments: Array<{ environment: string; deployment_status: string }>;
}): boolean {
  if (!UNAPPROVED_REVIEW_STATUSES.has(params.reviewStatus)) {
    return false;
  }

  const hasProtectedDeployment = params.deployments.some(
    (d) =>
      d.deployment_status === 'active' &&
      RELEASE_PROTECTED_ENVS.has(d.environment as DeploymentEnvironment),
  );
  if (hasProtectedDeployment) {
    return true;
  }

  return params.pullRequests.some((pr) => {
    if (pr.pr_state === 'closed' || !pr.base_branch) return false;
    const mappedEnv = params.branchEnvMap[pr.base_branch];
    return mappedEnv ? RELEASE_PROTECTED_ENVS.has(mappedEnv) : false;
  });
}

export async function recordContextEvent(
  db: ContextiaDb,
  user: AuthUser,
  input: RecordContextEventInput,
  notifier: NotificationProvider,
) {
  const { project } = await resolveProjectAccess(db, user, input.project_slug, [
    'dev',
    'tech_lead',
    'po',
  ]);

  const txResult = await db.transaction(async (tx) => {
    const [story] = await tx
      .select()
      .from(schema.stories)
      .where(
        and(eq(schema.stories.projectId, project.id), eq(schema.stories.code, input.story_code)),
      )
      .limit(1);

    if (!story) {
      throw notFound(
        `Historia '${input.story_code}' no encontrada en '${input.project_slug}'`,
        'STORY_NOT_FOUND',
      );
    }

    let caItem: typeof schema.caItems.$inferSelect | undefined;
    if (input.ca_code) {
      [caItem] = await tx
        .select()
        .from(schema.caItems)
        .where(
          and(eq(schema.caItems.storyId, story.id), eq(schema.caItems.caCode, input.ca_code)),
        )
        .limit(1);

      if (!caItem) {
        throw notFound(
          `Criterio '${input.ca_code}' no encontrado en historia '${input.story_code}'`,
          'CA_NOT_FOUND',
        );
      }
    }

    let supersededTarget: { id: string } | undefined;
    if (input.supersedes_record_code) {
      const targetSeq = parseRecordCode(input.supersedes_record_code);
      if (!targetSeq) {
        throw badRequest('supersedes_record_code inválido');
      }
      [supersededTarget] = await tx
        .select({ id: schema.contextRecords.id })
        .from(schema.contextRecords)
        .where(
          and(
            eq(schema.contextRecords.projectId, project.id),
            eq(schema.contextRecords.seqNumber, targetSeq),
          ),
        )
        .limit(1);

      if (!supersededTarget) {
        throw notFound(
          `Registro '${input.supersedes_record_code}' no encontrado en '${input.project_slug}'`,
          'RECORD_NOT_FOUND',
        );
      }
    }

    const [seqRow] = await tx
      .update(schema.projects)
      .set({ nextRecordSeq: sql`${schema.projects.nextRecordSeq} + 1` })
      .where(eq(schema.projects.id, project.id))
      .returning({ assignedSeq: sql<number>`${schema.projects.nextRecordSeq} - 1` });

    if (!seqRow) {
      throw new Error('Failed to allocate record sequence number');
    }

    const requiresReview = input.record_type === 'deviation' || input.requires_po_review === true;
    const reviewStatus = requiresReview ? ('pending_review' as const) : ('not_required' as const);

    const [created] = await tx
      .insert(schema.contextRecords)
      .values({
        projectId: project.id,
        seqNumber: seqRow.assignedSeq,
        storyId: story.id,
        caId: caItem?.id ?? null,
        recordType: input.record_type,
        originEnvironment: input.origin_environment,
        moduleName: input.module_name,
        summary: input.summary,
        expectedBehavior: input.expected_behavior ?? null,
        actualBehavior: input.actual_behavior,
        rationale: input.rationale,
        envConditions: input.env_conditions ?? null,
        lifecycleStatus: 'active',
        reviewStatus,
        authorId: user.id,
        agentIdentifier: input.agent_identifier ?? null,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to insert context record');
    }

    if (input.evidences.length > 0) {
      await tx.insert(schema.evidenceLinks).values(
        input.evidences.map((ev) => ({
          recordId: created.id,
          evidenceType: ev.evidence_type,
          referenceValue: ev.reference_value,
          lineRange: ev.line_range ?? null,
          note: ev.note ?? null,
        })),
      );
    }

    if (supersededTarget) {
      await tx
        .update(schema.contextRecords)
        .set({ lifecycleStatus: 'superseded', supersededBy: created.id })
        .where(eq(schema.contextRecords.id, supersededTarget.id));
    }

    let updatedCaStatus = caItem?.reviewStatus ?? null;
    if (caItem) {
      if (input.record_type === 'deviation') {
        updatedCaStatus = 'deviated_pending';
        await tx
          .update(schema.caItems)
          .set({ reviewStatus: 'deviated_pending', updatedAt: new Date() })
          .where(eq(schema.caItems.id, caItem.id));
      } else if (input.record_type === 'implementation' && !requiresReview) {
        const activeDeviations = await tx
          .select({ id: schema.contextRecords.id })
          .from(schema.contextRecords)
          .where(
            and(
              eq(schema.contextRecords.caId, caItem.id),
              eq(schema.contextRecords.recordType, 'deviation'),
              eq(schema.contextRecords.lifecycleStatus, 'active'),
            ),
          )
          .limit(1);

        if (activeDeviations.length === 0) {
          updatedCaStatus = 'implemented_as_spec';
          await tx
            .update(schema.caItems)
            .set({ reviewStatus: 'implemented_as_spec', updatedAt: new Date() })
            .where(eq(schema.caItems.id, caItem.id));
        }
      }
    }

    return {
      recordCode: formatRecordCode(created.seqNumber),
      reviewStatus,
      caStatus: updatedCaStatus,
      storyCode: story.code,
      caCode: caItem?.caCode ?? null,
      requiresReview,
    };
  });

  if (txResult.requiresReview) {
    void notifyReviewersOfPendingRecord(db, notifier, {
      projectId: project.id,
      projectSlug: project.slug,
      recordCode: txResult.recordCode,
      storyCode: txResult.storyCode,
      caCode: txResult.caCode,
      summary: input.summary,
      expectedBehavior: input.expected_behavior ?? null,
      actualBehavior: input.actual_behavior,
      rationale: input.rationale,
    });
  }

  return {
    record_code: txResult.recordCode,
    review_status: txResult.reviewStatus,
    ca_status: txResult.caStatus,
    notification_queued: txResult.requiresReview,
  };
}

async function notifyReviewersOfPendingRecord(
  db: ContextiaDb,
  notifier: NotificationProvider,
  params: {
    projectId: string;
    projectSlug: string;
    recordCode: string;
    storyCode: string;
    caCode: string | null;
    summary: string;
    expectedBehavior: string | null;
    actualBehavior: string;
    rationale?: string;
  },
): Promise<void> {
  try {
    const reviewers = await db
      .select({
        email: schema.users.email,
        notificationPrefs: schema.users.notificationPrefs,
      })
      .from(schema.projectMembers)
      .innerJoin(schema.users, eq(schema.projectMembers.userId, schema.users.id))
      .where(
        and(
          eq(schema.projectMembers.projectId, params.projectId),
          inArray(schema.projectMembers.role, ['po', 'tech_lead']),
        ),
      );

    const rendered = renderDeviationPendingEmail({
      appBaseUrl: config.APP_BASE_URL,
      projectSlug: params.projectSlug,
      recordCode: params.recordCode,
      storyCode: params.storyCode,
      caCode: params.caCode,
      summary: params.summary,
      expectedBehavior: params.expectedBehavior,
      actualBehavior: params.actualBehavior,
      rationale: params.rationale,
    });

    await Promise.all(
      reviewers
        .filter((r) => r.notificationPrefs?.email_on_deviation !== false)
        .map((r) =>
          notifier.send({
            projectId: params.projectId,
            recipientEmail: r.email,
            eventType: 'deviation_pending',
            referenceCode: params.recordCode,
            subject: rendered.subject,
            textBody: rendered.textBody,
            htmlBody: rendered.htmlBody,
          }),
        ),
    );
  } catch {
    // Non-blocking notification lookup
  }
}

export async function searchContextHistory(
  db: ContextiaDb,
  user: AuthUser,
  input: SearchContextHistoryInput,
) {
  const { project } = await resolveProjectAccess(db, user, input.project_slug);

  const conditions = [eq(schema.contextRecords.projectId, project.id)];
  if (input.only_active) {
    conditions.push(eq(schema.contextRecords.lifecycleStatus, 'active'));
  }
  if (input.story_code) {
    conditions.push(eq(schema.stories.code, input.story_code));
  }
  if (input.module_name) {
    conditions.push(ilike(schema.contextRecords.moduleName, input.module_name));
  }
  if (input.file_path) {
    const pattern = `%${input.file_path}%`;
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${schema.evidenceLinks} el
        WHERE el.record_id = ${schema.contextRecords.id}
          AND el.reference_value ILIKE ${pattern}
      )`,
    );
  }
  if (input.environment) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${schema.recordDeployments} rd
        WHERE rd.record_id = ${schema.contextRecords.id}
          AND rd.environment = ${input.environment}
          AND rd.deployment_status = 'active'
      )`,
    );
  }

  const trimmedQuery = input.query.trim();
  const likePattern = `%${trimmedQuery}%`;
  const tsRankExpr = sql<number>`GREATEST(
    ts_rank(${schema.contextRecords.searchVector}, websearch_to_tsquery('spanish', ${trimmedQuery})),
    ts_rank(${schema.contextRecords.searchVector}, websearch_to_tsquery('simple', ${trimmedQuery}))
  )`;

  conditions.push(
    or(
      sql`${schema.contextRecords.searchVector} @@ websearch_to_tsquery('spanish', ${trimmedQuery})`,
      sql`${schema.contextRecords.searchVector} @@ websearch_to_tsquery('simple', ${trimmedQuery})`,
      ilike(schema.contextRecords.summary, likePattern),
      ilike(schema.contextRecords.actualBehavior, likePattern),
      ilike(schema.contextRecords.moduleName, likePattern),
    )!,
  );

  const rows = await db
    .select({
      record: schema.contextRecords,
      storyCode: schema.stories.code,
      caCode: schema.caItems.caCode,
      rank: tsRankExpr,
    })
    .from(schema.contextRecords)
    .innerJoin(schema.stories, eq(schema.contextRecords.storyId, schema.stories.id))
    .leftJoin(schema.caItems, eq(schema.contextRecords.caId, schema.caItems.id))
    .where(and(...conditions))
    .orderBy(desc(tsRankExpr), desc(schema.contextRecords.createdAt))
    .limit(input.limit);

  const hydrated = await hydrateRecordsMetadata(
    db,
    rows.map((r) => r.record),
  );

  return {
    total: rows.length,
    results: rows.map((row) => ({
      record_code: formatRecordCode(row.record.seqNumber),
      story_code: row.storyCode,
      ca_code: row.caCode ?? null,
      record_type: row.record.recordType,
      lifecycle_status: row.record.lifecycleStatus,
      review_status: row.record.reviewStatus,
      module_name: row.record.moduleName,
      summary: row.record.summary,
      rationale: row.record.rationale,
      superseded_by_code: row.record.supersededBy
        ? (hydrated.supersededSeqById.get(row.record.supersededBy) ?? null)
        : null,
      deployments: hydrated.deploymentsByRecord.get(row.record.id) ?? [],
      evidences: hydrated.evidencesByRecord.get(row.record.id) ?? [],
      rank: Number(row.rank ?? 0),
      created_at: row.record.createdAt,
    })),
  };
}

export async function listRecords(
  db: ContextiaDb,
  user: AuthUser,
  projectSlug: string,
  query: ListRecordsQueryInput,
) {
  const { project } = await resolveProjectAccess(db, user, projectSlug);

  const conditions = [eq(schema.contextRecords.projectId, project.id)];
  if (!query.include_superseded) {
    conditions.push(eq(schema.contextRecords.lifecycleStatus, 'active'));
  }
  if (query.review_status) {
    conditions.push(eq(schema.contextRecords.reviewStatus, query.review_status));
  }
  if (query.record_type) {
    conditions.push(eq(schema.contextRecords.recordType, query.record_type));
  }
  if (query.story_code) {
    conditions.push(eq(schema.stories.code, query.story_code));
  }
  if (query.environment) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${schema.recordDeployments} rd
        WHERE rd.record_id = ${schema.contextRecords.id}
          AND rd.environment = ${query.environment}
          AND rd.deployment_status = 'active'
      )`,
    );
  }
  if (query.q && query.q.trim().length > 0) {
    const q = query.q.trim();
    const pattern = `%${q}%`;
    conditions.push(
      or(
        sql`${schema.contextRecords.searchVector} @@ websearch_to_tsquery('spanish', ${q})`,
        sql`${schema.contextRecords.searchVector} @@ websearch_to_tsquery('simple', ${q})`,
        ilike(schema.contextRecords.summary, pattern),
      )!,
    );
  }

  const rows = await db
    .select({
      record: schema.contextRecords,
      storyCode: schema.stories.code,
      caCode: schema.caItems.caCode,
      caOriginalText: schema.caItems.originalText,
      authorName: schema.users.name,
    })
    .from(schema.contextRecords)
    .innerJoin(schema.stories, eq(schema.contextRecords.storyId, schema.stories.id))
    .leftJoin(schema.caItems, eq(schema.contextRecords.caId, schema.caItems.id))
    .leftJoin(schema.users, eq(schema.contextRecords.authorId, schema.users.id))
    .where(and(...conditions))
    .orderBy(desc(schema.contextRecords.createdAt))
    .limit(query.limit);

  const hydrated = await hydrateRecordsMetadata(
    db,
    rows.map((r) => r.record),
    { includePrsAndComments: true },
  );

  return rows.map((row) => {
    const deployments = hydrated.deploymentsByRecord.get(row.record.id) ?? [];
    const pullRequests = hydrated.pullRequestsByRecord.get(row.record.id) ?? [];

    return {
      id: row.record.id,
      record_code: formatRecordCode(row.record.seqNumber),
      story_code: row.storyCode,
      ca_code: row.caCode ?? null,
      ca_original_text: row.caOriginalText ?? null,
      record_type: row.record.recordType,
      origin_environment: row.record.originEnvironment,
      module_name: row.record.moduleName,
      summary: row.record.summary,
      expected_behavior: row.record.expectedBehavior,
      actual_behavior: row.record.actualBehavior,
      rationale: row.record.rationale,
      env_conditions: row.record.envConditions,
      lifecycle_status: row.record.lifecycleStatus,
      review_status: row.record.reviewStatus,
      has_release_risk: computeReleaseRisk({
        reviewStatus: row.record.reviewStatus,
        branchEnvMap: project.branchEnvMap,
        pullRequests,
        deployments,
      }),
      author_name: row.authorName ?? null,
      agent_identifier: row.record.agentIdentifier,
      deployments,
      evidences: hydrated.evidencesByRecord.get(row.record.id) ?? [],
      pull_requests: pullRequests,
      review_comments: hydrated.commentsByRecord.get(row.record.id) ?? [],
      created_at: row.record.createdAt,
    };
  });
}

export async function getRecordDetail(
  db: ContextiaDb,
  user: AuthUser,
  projectSlug: string,
  recordCode: string,
) {
  const { project } = await resolveProjectAccess(db, user, projectSlug);
  const seqNumber = parseRecordCode(recordCode);
  if (!seqNumber) {
    throw badRequest(`Código de registro inválido: '${recordCode}'`);
  }

  const [row] = await db
    .select({
      record: schema.contextRecords,
      storyCode: schema.stories.code,
      storyTitle: schema.stories.title,
      caCode: schema.caItems.caCode,
      caOriginalText: schema.caItems.originalText,
      authorName: schema.users.name,
    })
    .from(schema.contextRecords)
    .innerJoin(schema.stories, eq(schema.contextRecords.storyId, schema.stories.id))
    .leftJoin(schema.caItems, eq(schema.contextRecords.caId, schema.caItems.id))
    .leftJoin(schema.users, eq(schema.contextRecords.authorId, schema.users.id))
    .where(
      and(
        eq(schema.contextRecords.projectId, project.id),
        eq(schema.contextRecords.seqNumber, seqNumber),
      ),
    )
    .limit(1);

  if (!row) {
    throw notFound(`Registro '${recordCode}' no encontrado`, 'RECORD_NOT_FOUND');
  }

  const [evidences, prs, deployments, comments] = await Promise.all([
    db
      .select()
      .from(schema.evidenceLinks)
      .where(eq(schema.evidenceLinks.recordId, row.record.id)),
    db
      .select()
      .from(schema.recordPullRequests)
      .where(eq(schema.recordPullRequests.recordId, row.record.id)),
    db
      .select()
      .from(schema.recordDeployments)
      .where(eq(schema.recordDeployments.recordId, row.record.id)),
    db
      .select({
        comment: schema.reviewComments,
        authorName: schema.users.name,
      })
      .from(schema.reviewComments)
      .leftJoin(schema.users, eq(schema.reviewComments.authorId, schema.users.id))
      .where(eq(schema.reviewComments.recordId, row.record.id))
      .orderBy(asc(schema.reviewComments.createdAt)),
  ]);

  return {
    record_code: formatRecordCode(row.record.seqNumber),
    story_code: row.storyCode,
    story_title: row.storyTitle,
    ca_code: row.caCode ?? null,
    ca_original_text: row.caOriginalText ?? null,
    record_type: row.record.recordType,
    origin_environment: row.record.originEnvironment,
    module_name: row.record.moduleName,
    summary: row.record.summary,
    expected_behavior: row.record.expectedBehavior,
    actual_behavior: row.record.actualBehavior,
    rationale: row.record.rationale,
    env_conditions: row.record.envConditions,
    lifecycle_status: row.record.lifecycleStatus,
    review_status: row.record.reviewStatus,
    author_name: row.authorName ?? null,
    agent_identifier: row.record.agentIdentifier,
    evidences,
    pull_requests: prs,
    deployments,
    review_comments: comments.map((c) => ({
      feedback_code: formatFeedbackCode(c.comment.seqNumber),
      author_name: c.authorName ?? null,
      author_role: c.comment.authorRole,
      action: c.comment.action,
      comment: c.comment.comment,
      is_resolved: c.comment.isResolved,
      resolution_note: c.comment.resolutionNote,
      created_at: c.comment.createdAt,
    })),
    created_at: row.record.createdAt,
  };
}

async function hydrateRecordsMetadata(
  db: ContextiaDb,
  records: (typeof schema.contextRecords.$inferSelect)[],
  options: { includePrsAndComments?: boolean } = {},
) {
  const recordIds = records.map((r) => r.id);
  const supersededIds = records
    .map((r) => r.supersededBy)
    .filter((id): id is string => Boolean(id));

  const [evidences, deployments, supersededRows, pullRequests, comments] = await Promise.all([
    recordIds.length === 0
      ? []
      : db
          .select()
          .from(schema.evidenceLinks)
          .where(inArray(schema.evidenceLinks.recordId, recordIds)),
    recordIds.length === 0
      ? []
      : db
          .select()
          .from(schema.recordDeployments)
          .where(inArray(schema.recordDeployments.recordId, recordIds)),
    supersededIds.length === 0
      ? []
      : db
          .select({
            id: schema.contextRecords.id,
            seqNumber: schema.contextRecords.seqNumber,
          })
          .from(schema.contextRecords)
          .where(inArray(schema.contextRecords.id, supersededIds)),
    !options.includePrsAndComments || recordIds.length === 0
      ? []
      : db
          .select()
          .from(schema.recordPullRequests)
          .where(inArray(schema.recordPullRequests.recordId, recordIds)),
    !options.includePrsAndComments || recordIds.length === 0
      ? []
      : db
          .select({
            comment: schema.reviewComments,
            authorName: schema.users.name,
          })
          .from(schema.reviewComments)
          .leftJoin(schema.users, eq(schema.reviewComments.authorId, schema.users.id))
          .where(inArray(schema.reviewComments.recordId, recordIds))
          .orderBy(asc(schema.reviewComments.createdAt)),
  ]);

  const evidencesByRecord = new Map<
    string,
    { evidence_type: string; reference_value: string; line_range: string | null }[]
  >();
  for (const e of evidences) {
    const list = evidencesByRecord.get(e.recordId) ?? [];
    list.push({
      evidence_type: e.evidenceType,
      reference_value: e.referenceValue,
      line_range: e.lineRange,
    });
    evidencesByRecord.set(e.recordId, list);
  }

  const deploymentsByRecord = new Map<
    string,
    { environment: string; deployment_status: string; commit_sha: string; pr_number: number | null }[]
  >();
  for (const d of deployments) {
    const list = deploymentsByRecord.get(d.recordId) ?? [];
    list.push({
      environment: d.environment,
      deployment_status: d.deploymentStatus,
      commit_sha: d.commitSha,
      pr_number: d.prNumber,
    });
    deploymentsByRecord.set(d.recordId, list);
  }

  const supersededSeqById = new Map<string, string>();
  for (const s of supersededRows) {
    supersededSeqById.set(s.id, formatRecordCode(s.seqNumber));
  }

  const pullRequestsByRecord = new Map<
    string,
    { pr_number: number; pr_url: string; pr_state: string; base_branch: string | null }[]
  >();
  for (const pr of pullRequests) {
    const list = pullRequestsByRecord.get(pr.recordId) ?? [];
    list.push({
      pr_number: pr.prNumber,
      pr_url: pr.prUrl,
      pr_state: pr.prState,
      base_branch: pr.baseBranch,
    });
    pullRequestsByRecord.set(pr.recordId, list);
  }

  const commentsByRecord = new Map<
    string,
    {
      feedback_code: string;
      author_name: string | null;
      author_role: string;
      action: string;
      comment: string;
      is_resolved: boolean;
      resolution_note: string | null;
      created_at: Date;
    }[]
  >();
  for (const c of comments) {
    const list = commentsByRecord.get(c.comment.recordId) ?? [];
    list.push({
      feedback_code: formatFeedbackCode(c.comment.seqNumber),
      author_name: c.authorName ?? null,
      author_role: c.comment.authorRole,
      action: c.comment.action,
      comment: c.comment.comment,
      is_resolved: c.comment.isResolved,
      resolution_note: c.comment.resolutionNote,
      created_at: c.comment.createdAt,
    });
    commentsByRecord.set(c.comment.recordId, list);
  }

  return {
    evidencesByRecord,
    deploymentsByRecord,
    supersededSeqById,
    pullRequestsByRecord,
    commentsByRecord,
  };
}
