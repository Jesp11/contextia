import {
  type CreateReviewActionInput,
  formatFeedbackCode,
  formatRecordCode,
  type ListPendingFeedbackInput,
  parseFeedbackCode,
  parseRecordCode,
  type ResolveReviewFeedbackInput,
  type ReviewAuthorRole,
} from '@contextia/shared';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { type AuthUser, resolveProjectAccess } from '../auth/guards.js';
import { config } from '../config.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { badRequest, conflict, notFound } from '../errors.js';
import type { NotificationProvider } from '../notifications/provider.js';
import {
  renderChangesRequestedEmail,
  renderFeedbackResolvedEmail,
} from '../notifications/templates.js';

export async function createReviewAction(
  db: ContextiaDb,
  user: AuthUser,
  projectSlug: string,
  recordCode: string,
  input: CreateReviewActionInput,
  notifier: NotificationProvider,
) {
  const allowedRoles =
    input.action === 'reply' ? (['dev', 'tech_lead', 'po'] as const) : (['po', 'tech_lead'] as const);
  const { project, effectiveRole } = await resolveProjectAccess(
    db,
    user,
    projectSlug,
    allowedRoles,
  );

  const seqNumber = parseRecordCode(recordCode);
  if (!seqNumber) {
    throw badRequest(`Código de registro inválido: '${recordCode}'`);
  }

  const authorRole: ReviewAuthorRole =
    effectiveRole === 'po' ? 'po' : effectiveRole === 'tech_lead' ? 'tech_lead' : 'dev';

  const txResult = await db.transaction(async (tx) => {
    const [record] = await tx
      .select()
      .from(schema.contextRecords)
      .where(
        and(
          eq(schema.contextRecords.projectId, project.id),
          eq(schema.contextRecords.seqNumber, seqNumber),
        ),
      )
      .limit(1);

    if (!record) {
      throw notFound(`Registro '${recordCode}' no encontrado`, 'RECORD_NOT_FOUND');
    }

    const [seqRow] = await tx
      .update(schema.projects)
      .set({ nextFeedbackSeq: sql`${schema.projects.nextFeedbackSeq} + 1` })
      .where(eq(schema.projects.id, project.id))
      .returning({ assignedSeq: sql<number>`${schema.projects.nextFeedbackSeq} - 1` });

    if (!seqRow) {
      throw new Error('Failed to allocate feedback sequence number');
    }

    const isResolved = input.action !== 'request_changes' && input.action !== 'reject';

    const [commentRow] = await tx
      .insert(schema.reviewComments)
      .values({
        projectId: project.id,
        seqNumber: seqRow.assignedSeq,
        recordId: record.id,
        authorId: user.id,
        authorRole,
        action: input.action,
        comment: input.comment,
        isResolved,
      })
      .returning();

    if (!commentRow) {
      throw new Error('Failed to insert review comment');
    }

    let nextRecordReviewStatus = record.reviewStatus;
    if (input.action === 'approve' || input.action === 'approve_with_notes') {
      nextRecordReviewStatus = 'approved';
    } else if (input.action === 'request_changes') {
      nextRecordReviewStatus = 'changes_requested';
    } else if (input.action === 'reject') {
      nextRecordReviewStatus = 'rejected';
    }

    if (nextRecordReviewStatus !== record.reviewStatus) {
      await tx
        .update(schema.contextRecords)
        .set({ reviewStatus: nextRecordReviewStatus })
        .where(eq(schema.contextRecords.id, record.id));
    }

    if (record.caId && input.action !== 'reply') {
      const [caItem] = await tx
        .select()
        .from(schema.caItems)
        .where(eq(schema.caItems.id, record.caId))
        .limit(1);

      if (caItem) {
        let nextCaStatus = caItem.reviewStatus;
        if (input.action === 'approve' || input.action === 'approve_with_notes') {
          if (
            record.recordType === 'deviation' ||
            caItem.reviewStatus === 'deviated_pending' ||
            caItem.reviewStatus === 'changes_requested' ||
            caItem.reviewStatus === 'rejected'
          ) {
            nextCaStatus =
              record.recordType === 'implementation' ? 'implemented_as_spec' : 'deviated_approved';
          }
        } else if (input.action === 'request_changes') {
          nextCaStatus = 'changes_requested';
        } else if (input.action === 'reject') {
          nextCaStatus = 'rejected';
        }

        if (nextCaStatus !== caItem.reviewStatus) {
          await tx
            .update(schema.caItems)
            .set({ reviewStatus: nextCaStatus, updatedAt: new Date() })
            .where(eq(schema.caItems.id, caItem.id));
        }
      }
    }

    const [story] = await tx
      .select({ code: schema.stories.code })
      .from(schema.stories)
      .where(eq(schema.stories.id, record.storyId))
      .limit(1);

    return {
      feedbackCode: formatFeedbackCode(commentRow.seqNumber),
      recordCode: formatRecordCode(record.seqNumber),
      storyCode: story?.code ?? 'HU',
      reviewStatus: nextRecordReviewStatus,
      authorId: record.authorId,
      isResolved,
    };
  });

  if (
    (input.action === 'request_changes' || input.action === 'reject') &&
    txResult.authorId &&
    txResult.authorId !== user.id
  ) {
    void notifyDeveloperOfFeedback(db, notifier, {
      projectId: project.id,
      projectSlug: project.slug,
      storyCode: txResult.storyCode,
      recipientUserId: txResult.authorId,
      feedbackCode: txResult.feedbackCode,
      recordCode: txResult.recordCode,
      action: input.action,
      comment: input.comment,
    });
  }

  return {
    feedback_code: txResult.feedbackCode,
    record_code: txResult.recordCode,
    action: input.action,
    review_status: txResult.reviewStatus,
    is_resolved: txResult.isResolved,
  };
}

async function notifyDeveloperOfFeedback(
  db: ContextiaDb,
  notifier: NotificationProvider,
  params: {
    projectId: string;
    projectSlug: string;
    storyCode: string;
    recipientUserId: string;
    feedbackCode: string;
    recordCode: string;
    action: 'request_changes' | 'reject';
    comment: string;
  },
): Promise<void> {
  try {
    const [author] = await db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, params.recipientUserId))
      .limit(1);

    if (!author) return;

    const rendered = renderChangesRequestedEmail({
      appBaseUrl: config.APP_BASE_URL,
      projectSlug: params.projectSlug,
      storyCode: params.storyCode,
      feedbackCode: params.feedbackCode,
      recordCode: params.recordCode,
      action: params.action,
      comment: params.comment,
    });

    await notifier.send({
      projectId: params.projectId,
      recipientEmail: author.email,
      eventType: 'changes_requested',
      referenceCode: params.feedbackCode,
      subject: rendered.subject,
      textBody: rendered.textBody,
      htmlBody: rendered.htmlBody,
    });
  } catch {
    // Non-blocking
  }
}

export async function listPendingFeedback(
  db: ContextiaDb,
  user: AuthUser,
  input: ListPendingFeedbackInput,
) {
  let projectIds: string[] = [];

  if (input.project_slug) {
    const { project } = await resolveProjectAccess(db, user, input.project_slug);
    projectIds = [project.id];
  } else if (user.globalRole === 'admin') {
    const allProjects = await db.select({ id: schema.projects.id }).from(schema.projects);
    projectIds = allProjects.map((p) => p.id);
  } else {
    const memberships = await db
      .select({ projectId: schema.projectMembers.projectId })
      .from(schema.projectMembers)
      .where(eq(schema.projectMembers.userId, user.id));
    projectIds = memberships.map((m) => m.projectId);
  }

  if (projectIds.length === 0) {
    return { count: 0, items: [] };
  }

  const conditions = [
    inArray(schema.reviewComments.projectId, projectIds),
    eq(schema.reviewComments.isResolved, false),
    inArray(schema.contextRecords.reviewStatus, ['changes_requested', 'rejected']),
  ];

  if (input.story_code) {
    conditions.push(eq(schema.stories.code, input.story_code));
  }
  if (input.only_mine) {
    conditions.push(eq(schema.contextRecords.authorId, user.id));
  }

  const rows = await db
    .select({
      comment: schema.reviewComments,
      recordSeq: schema.contextRecords.seqNumber,
      recordReviewStatus: schema.contextRecords.reviewStatus,
      projectSlug: schema.projects.slug,
      storyCode: schema.stories.code,
      caCode: schema.caItems.caCode,
      caText: schema.caItems.originalText,
      authorName: schema.users.name,
    })
    .from(schema.reviewComments)
    .innerJoin(schema.contextRecords, eq(schema.reviewComments.recordId, schema.contextRecords.id))
    .innerJoin(schema.projects, eq(schema.reviewComments.projectId, schema.projects.id))
    .innerJoin(schema.stories, eq(schema.contextRecords.storyId, schema.stories.id))
    .leftJoin(schema.caItems, eq(schema.contextRecords.caId, schema.caItems.id))
    .leftJoin(schema.users, eq(schema.reviewComments.authorId, schema.users.id))
    .where(and(...conditions))
    .orderBy(asc(schema.reviewComments.createdAt));

  return {
    count: rows.length,
    items: rows.map((row) => ({
      feedback_code: formatFeedbackCode(row.comment.seqNumber),
      project_slug: row.projectSlug,
      story_code: row.storyCode,
      ca_code: row.caCode ?? null,
      ca_original_text: row.caText ?? null,
      record_code: formatRecordCode(row.recordSeq),
      action: row.comment.action,
      review_status: row.recordReviewStatus,
      comment: row.comment.comment,
      author_name: row.authorName ?? null,
      created_at: row.comment.createdAt,
    })),
  };
}

export async function resolveReviewFeedback(
  db: ContextiaDb,
  user: AuthUser,
  input: ResolveReviewFeedbackInput,
  notifier: NotificationProvider,
) {
  const { project } = await resolveProjectAccess(db, user, input.project_slug, [
    'dev',
    'tech_lead',
    'po',
  ]);

  const feedbackSeq = parseFeedbackCode(input.feedback_code);
  if (!feedbackSeq) {
    throw badRequest(`Código de feedback inválido: '${input.feedback_code}'`);
  }

  const txResult = await db.transaction(async (tx) => {
    const [comment] = await tx
      .select()
      .from(schema.reviewComments)
      .where(
        and(
          eq(schema.reviewComments.projectId, project.id),
          eq(schema.reviewComments.seqNumber, feedbackSeq),
        ),
      )
      .limit(1);

    if (!comment) {
      throw notFound(`Feedback '${input.feedback_code}' no encontrado`, 'FEEDBACK_NOT_FOUND');
    }

    if (comment.isResolved) {
      throw conflict(`El feedback '${input.feedback_code}' ya fue resuelto`, 'FEEDBACK_ALREADY_RESOLVED');
    }

    const [targetRecord] = await tx
      .select()
      .from(schema.contextRecords)
      .where(eq(schema.contextRecords.id, comment.recordId))
      .limit(1);

    if (!targetRecord) {
      throw notFound('Registro asociado no encontrado', 'RECORD_NOT_FOUND');
    }

    let resolutionRecordId: string | null = null;
    if (input.resolution_record_code) {
      const resSeq = parseRecordCode(input.resolution_record_code);
      if (!resSeq) {
        throw badRequest(`Código resolution_record_code inválido: '${input.resolution_record_code}'`);
      }
      const [resRecord] = await tx
        .select({ id: schema.contextRecords.id })
        .from(schema.contextRecords)
        .where(
          and(
            eq(schema.contextRecords.projectId, project.id),
            eq(schema.contextRecords.seqNumber, resSeq),
          ),
        )
        .limit(1);

      if (!resRecord) {
        throw notFound(
          `Registro de resolución '${input.resolution_record_code}' no encontrado`,
          'RECORD_NOT_FOUND',
        );
      }
      resolutionRecordId = resRecord.id;
    }

    await tx
      .update(schema.reviewComments)
      .set({
        isResolved: true,
        resolutionNote: input.resolution_note,
        resolvedByRecordId: resolutionRecordId,
      })
      .where(eq(schema.reviewComments.id, comment.id));

    let updatedReviewStatus = targetRecord.reviewStatus;
    if (
      targetRecord.reviewStatus === 'changes_requested' ||
      targetRecord.reviewStatus === 'rejected'
    ) {
      updatedReviewStatus = 'pending_review';
      await tx
        .update(schema.contextRecords)
        .set({ reviewStatus: 'pending_review' })
        .where(eq(schema.contextRecords.id, targetRecord.id));

      if (targetRecord.caId) {
        await tx
          .update(schema.caItems)
          .set({
            reviewStatus:
              targetRecord.recordType === 'deviation' ? 'deviated_pending' : 'pending',
            updatedAt: new Date(),
          })
          .where(eq(schema.caItems.id, targetRecord.caId));
      }
    }

    return {
      feedbackCode: formatFeedbackCode(comment.seqNumber),
      recordCode: formatRecordCode(targetRecord.seqNumber),
      updatedReviewStatus,
      reviewerId: comment.authorId,
    };
  });

  if (txResult.reviewerId && txResult.reviewerId !== user.id) {
    void notifyReviewerOfResolution(db, notifier, {
      projectId: project.id,
      projectSlug: project.slug,
      reviewerUserId: txResult.reviewerId,
      feedbackCode: txResult.feedbackCode,
      recordCode: txResult.recordCode,
      resolutionNote: input.resolution_note,
      resolutionRecordCode: input.resolution_record_code,
    });
  }

  return {
    feedback_code: txResult.feedbackCode,
    is_resolved: true,
    record_code: txResult.recordCode,
    updated_review_status: txResult.updatedReviewStatus,
  };
}

async function notifyReviewerOfResolution(
  db: ContextiaDb,
  notifier: NotificationProvider,
  params: {
    projectId: string;
    projectSlug: string;
    reviewerUserId: string;
    feedbackCode: string;
    recordCode: string;
    resolutionNote: string;
    resolutionRecordCode?: string;
  },
): Promise<void> {
  try {
    const [reviewer] = await db
      .select({ email: schema.users.email })
      .from(schema.users)
      .where(eq(schema.users.id, params.reviewerUserId))
      .limit(1);

    if (!reviewer) return;

    const rendered = renderFeedbackResolvedEmail({
      appBaseUrl: config.APP_BASE_URL,
      projectSlug: params.projectSlug,
      feedbackCode: params.feedbackCode,
      recordCode: params.recordCode,
      resolutionNote: params.resolutionNote,
      resolutionRecordCode: params.resolutionRecordCode,
    });

    await notifier.send({
      projectId: params.projectId,
      recipientEmail: reviewer.email,
      eventType: 'feedback_resolved',
      referenceCode: params.feedbackCode,
      subject: rendered.subject,
      textBody: rendered.textBody,
      htmlBody: rendered.htmlBody,
    });
  } catch {
    // Non-blocking
  }
}
