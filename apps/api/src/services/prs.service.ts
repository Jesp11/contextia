import { formatRecordCode, type LinkPrToRecordsInput, parseRecordCode } from '@contextia/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { type AuthUser, resolveProjectAccess } from '../auth/guards.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { badRequest, notFound } from '../errors.js';

function inferRepoFromPrUrl(prUrl: string): string | null {
  const match = /github\.com\/([^/]+\/[^/]+)\/pull\/\d+/i.exec(prUrl);
  return match?.[1] ?? null;
}

export async function linkPrToRecords(
  db: ContextiaDb,
  user: AuthUser,
  input: LinkPrToRecordsInput,
) {
  const { project } = await resolveProjectAccess(db, user, input.project_slug, [
    'dev',
    'tech_lead',
    'po',
  ]);

  const seqNumbers: number[] = [];
  for (const code of input.record_codes) {
    const parsed = parseRecordCode(code);
    if (!parsed) {
      throw badRequest(`Código de registro inválido: '${code}'`);
    }
    seqNumbers.push(parsed);
  }

  const uniqueSeqs = Array.from(new Set(seqNumbers));
  const records = await db
    .select()
    .from(schema.contextRecords)
    .where(
      and(
        eq(schema.contextRecords.projectId, project.id),
        inArray(schema.contextRecords.seqNumber, uniqueSeqs),
      ),
    );

  if (records.length !== uniqueSeqs.length) {
    const foundSeqs = new Set(records.map((r) => r.seqNumber));
    const missing = uniqueSeqs.filter((s) => !foundSeqs.has(s)).map(formatRecordCode);
    throw notFound(`Registros no encontrados: ${missing.join(', ')}`, 'RECORD_NOT_FOUND');
  }

  const repoFullName =
    project.githubRepo ?? inferRepoFromPrUrl(input.pr_url) ?? `${project.slug}/unknown`;

  const now = new Date();
  await db.transaction(async (tx) => {
    for (const record of records) {
      await tx
        .insert(schema.recordPullRequests)
        .values({
          recordId: record.id,
          repoFullName,
          prNumber: input.pr_number,
          prUrl: input.pr_url,
          headBranch: input.head_branch ?? null,
          baseBranch: input.base_branch ?? null,
          prState: 'open',
          linkedBy: 'mcp',
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            schema.recordPullRequests.recordId,
            schema.recordPullRequests.repoFullName,
            schema.recordPullRequests.prNumber,
          ],
          set: {
            prUrl: input.pr_url,
            headBranch: input.head_branch ?? null,
            baseBranch: input.base_branch ?? null,
            updatedAt: now,
          },
        });

      const existingEvidence = await tx
        .select({ id: schema.evidenceLinks.id })
        .from(schema.evidenceLinks)
        .where(
          and(
            eq(schema.evidenceLinks.recordId, record.id),
            eq(schema.evidenceLinks.evidenceType, 'pr'),
            eq(schema.evidenceLinks.referenceValue, input.pr_url),
          ),
        )
        .limit(1);

      if (existingEvidence.length === 0) {
        await tx.insert(schema.evidenceLinks).values({
          recordId: record.id,
          evidenceType: 'pr',
          referenceValue: input.pr_url,
          note: `PR #${input.pr_number}`,
        });
      }
    }
  });

  return {
    linked_records: records.map((r) => formatRecordCode(r.seqNumber)),
    pr_number: input.pr_number,
    pr_url: input.pr_url,
  };
}
