import {
  formatRecordCode,
  type GetStoryContextInput,
  type IngestStorySpecInput,
} from '@contextia/shared';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { type AuthUser, resolveProjectAccess } from '../auth/guards.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { notFound } from '../errors.js';

export async function ingestStorySpec(
  db: ContextiaDb,
  user: AuthUser,
  input: IngestStorySpecInput,
) {
  const { project } = await resolveProjectAccess(db, user, input.project_slug, [
    'dev',
    'tech_lead',
    'po',
  ]);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.stories)
      .where(
        and(eq(schema.stories.projectId, project.id), eq(schema.stories.code, input.code)),
      )
      .limit(1);

    const now = new Date();
    let storyId: string;
    let storyStatus = input.status ?? existing?.status ?? 'open';
    const created = !existing;

    if (!existing) {
      const [inserted] = await tx
        .insert(schema.stories)
        .values({
          projectId: project.id,
          code: input.code,
          title: input.title,
          description: input.description,
          technicalNotes: input.technical_notes ?? null,
          externalId: input.external_id ?? null,
          externalUrl: input.external_url ?? null,
          status: storyStatus,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (!inserted) {
        throw new Error('Failed to insert story');
      }
      storyId = inserted.id;
      storyStatus = inserted.status;
    } else {
      const [updated] = await tx
        .update(schema.stories)
        .set({
          title: input.title,
          description: input.description,
          technicalNotes: input.technical_notes ?? existing.technicalNotes,
          externalId: input.external_id ?? existing.externalId,
          externalUrl: input.external_url ?? existing.externalUrl,
          status: storyStatus,
          updatedAt: now,
        })
        .where(eq(schema.stories.id, existing.id))
        .returning();

      storyId = existing.id;
      storyStatus = updated?.status ?? existing.status;
    }

    for (const ca of input.ca_list) {
      await tx
        .insert(schema.caItems)
        .values({
          storyId,
          caCode: ca.ca_code,
          originalText: ca.original_text,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [schema.caItems.storyId, schema.caItems.caCode],
          set: {
            originalText: ca.original_text,
            updatedAt: now,
          },
        });
    }

    return {
      story_code: input.code,
      status: storyStatus,
      ca_count: input.ca_list.length,
      created,
    };
  });
}

export async function listStories(db: ContextiaDb, user: AuthUser, projectSlug: string) {
  const { project } = await resolveProjectAccess(db, user, projectSlug);

  const storyRows = await db
    .select()
    .from(schema.stories)
    .where(eq(schema.stories.projectId, project.id))
    .orderBy(desc(schema.stories.updatedAt));

  if (storyRows.length === 0) {
    return [];
  }

  const storyIds = storyRows.map((s) => s.id);
  const cas = await db
    .select({
      storyId: schema.caItems.storyId,
      reviewStatus: schema.caItems.reviewStatus,
    })
    .from(schema.caItems)
    .where(inArray(schema.caItems.storyId, storyIds));

  const countsByStory = new Map<string, Record<string, number>>();
  for (const ca of cas) {
    const bucket = countsByStory.get(ca.storyId) ?? { total: 0 };
    bucket.total = (bucket.total ?? 0) + 1;
    bucket[ca.reviewStatus] = (bucket[ca.reviewStatus] ?? 0) + 1;
    countsByStory.set(ca.storyId, bucket);
  }

  return storyRows.map((s) => ({
    id: s.id,
    code: s.code,
    title: s.title,
    status: s.status,
    externalId: s.externalId,
    externalUrl: s.externalUrl,
    caCounts: countsByStory.get(s.id) ?? { total: 0 },
    updatedAt: s.updatedAt,
  }));
}

export async function getStoryContext(
  db: ContextiaDb,
  user: AuthUser,
  input: GetStoryContextInput,
) {
  const { project } = await resolveProjectAccess(db, user, input.project_slug);

  const [story] = await db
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

  const caRows = await db
    .select()
    .from(schema.caItems)
    .where(eq(schema.caItems.storyId, story.id))
    .orderBy(asc(schema.caItems.caCode));

  const caById = new Map(caRows.map((c) => [c.id, c]));

  const recordConditions = [eq(schema.contextRecords.storyId, story.id)];
  if (!input.include_superseded) {
    recordConditions.push(eq(schema.contextRecords.lifecycleStatus, 'active'));
  }

  const recordRows = await db
    .select()
    .from(schema.contextRecords)
    .where(and(...recordConditions))
    .orderBy(asc(schema.contextRecords.seqNumber));

  const recordIds = recordRows.map((r) => r.id);

  const [evidences, prs, deployments] =
    recordIds.length === 0
      ? [[], [], []]
      : await Promise.all([
          db
            .select()
            .from(schema.evidenceLinks)
            .where(inArray(schema.evidenceLinks.recordId, recordIds)),
          db
            .select()
            .from(schema.recordPullRequests)
            .where(inArray(schema.recordPullRequests.recordId, recordIds)),
          db
            .select()
            .from(schema.recordDeployments)
            .where(inArray(schema.recordDeployments.recordId, recordIds)),
        ]);

  const evidenceByRecord = new Map<string, typeof evidences>();
  for (const ev of evidences) {
    const list = evidenceByRecord.get(ev.recordId) ?? [];
    list.push(ev);
    evidenceByRecord.set(ev.recordId, list);
  }

  const prsByRecord = new Map<string, typeof prs>();
  for (const pr of prs) {
    const list = prsByRecord.get(pr.recordId) ?? [];
    list.push(pr);
    prsByRecord.set(pr.recordId, list);
  }

  const deploymentsByRecord = new Map<string, typeof deployments>();
  for (const dep of deployments) {
    const list = deploymentsByRecord.get(dep.recordId) ?? [];
    list.push(dep);
    deploymentsByRecord.set(dep.recordId, list);
  }

  const filteredRecords = input.environment
    ? recordRows.filter((rec) => {
        const deps = deploymentsByRecord.get(rec.id) ?? [];
        return deps.some(
          (d) => d.environment === input.environment && d.deploymentStatus === 'active',
        );
      })
    : recordRows;

  return {
    project_slug: project.slug,
    story: {
      code: story.code,
      title: story.title,
      description: story.description,
      technical_notes: story.technicalNotes,
      external_id: story.externalId,
      external_url: story.externalUrl,
      status: story.status,
      updated_at: story.updatedAt,
    },
    ca_items: caRows.map((c) => ({
      ca_code: c.caCode,
      original_text: c.originalText,
      review_status: c.reviewStatus,
      updated_at: c.updatedAt,
    })),
    records: filteredRecords.map((rec) => ({
      record_code: formatRecordCode(rec.seqNumber),
      ca_code: rec.caId ? (caById.get(rec.caId)?.caCode ?? null) : null,
      record_type: rec.recordType,
      origin_environment: rec.originEnvironment,
      module_name: rec.moduleName,
      lifecycle_status: rec.lifecycleStatus,
      review_status: rec.reviewStatus,
      summary: rec.summary,
      expected_behavior: rec.expectedBehavior,
      actual_behavior: rec.actualBehavior,
      rationale: rec.rationale,
      env_conditions: rec.envConditions,
      agent_identifier: rec.agentIdentifier,
      deployments: (deploymentsByRecord.get(rec.id) ?? []).map((d) => ({
        environment: d.environment,
        deployment_status: d.deploymentStatus,
        git_branch: d.gitBranch,
        git_tag: d.gitTag,
        commit_sha: d.commitSha,
        pr_number: d.prNumber,
        deployed_at: d.deployedAt,
      })),
      evidences: (evidenceByRecord.get(rec.id) ?? []).map((e) => ({
        evidence_type: e.evidenceType,
        reference_value: e.referenceValue,
        line_range: e.lineRange,
        note: e.note,
      })),
      pull_requests: (prsByRecord.get(rec.id) ?? []).map((p) => ({
        pr_number: p.prNumber,
        pr_url: p.prUrl,
        pr_state: p.prState,
        base_branch: p.baseBranch,
      })),
      created_at: rec.createdAt,
    })),
  };
}
