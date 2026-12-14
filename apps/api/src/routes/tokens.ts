import { createApiTokenSchema } from '@contextia/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeSessionGuard } from '../auth/guards.js';
import { generateApiToken } from '../auth/tokens.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { notFound } from '../errors.js';

const tokenIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export function registerTokenRoutes(app: FastifyInstance, db: ContextiaDb): void {
  const requireSession = makeSessionGuard(db);

  app.get('/api/v1/tokens', { preHandler: requireSession }, async (request, reply) => {
    const user = request.authUser!;
    const tokens = await db
      .select({
        id: schema.apiTokens.id,
        name: schema.apiTokens.name,
        tokenPrefix: schema.apiTokens.tokenPrefix,
        scopes: schema.apiTokens.scopes,
        lastUsedAt: schema.apiTokens.lastUsedAt,
        expiresAt: schema.apiTokens.expiresAt,
        revokedAt: schema.apiTokens.revokedAt,
        createdAt: schema.apiTokens.createdAt,
      })
      .from(schema.apiTokens)
      .where(eq(schema.apiTokens.userId, user.id))
      .orderBy(desc(schema.apiTokens.createdAt));

    return reply.status(200).send({ tokens });
  });

  app.post('/api/v1/tokens', { preHandler: requireSession }, async (request, reply) => {
    const user = request.authUser!;
    const input = createApiTokenSchema.parse(request.body);
    const { plainToken, tokenPrefix, tokenHash } = generateApiToken();

    const expiresAt = input.expires_in_days
      ? new Date(Date.now() + input.expires_in_days * 24 * 60 * 60 * 1000)
      : null;

    const [created] = await db
      .insert(schema.apiTokens)
      .values({
        userId: user.id,
        name: input.name,
        tokenPrefix,
        tokenHash,
        scopes: input.scopes,
        expiresAt,
      })
      .returning({
        id: schema.apiTokens.id,
        name: schema.apiTokens.name,
        tokenPrefix: schema.apiTokens.tokenPrefix,
        scopes: schema.apiTokens.scopes,
        expiresAt: schema.apiTokens.expiresAt,
        createdAt: schema.apiTokens.createdAt,
      });

    return reply.status(201).send({
      token: created,
      plain_token: plainToken,
    });
  });

  app.delete('/api/v1/tokens/:id', { preHandler: requireSession }, async (request, reply) => {
    const user = request.authUser!;
    const { id } = tokenIdParamsSchema.parse(request.params);

    const [revoked] = await db
      .update(schema.apiTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(schema.apiTokens.id, id), eq(schema.apiTokens.userId, user.id)))
      .returning({ id: schema.apiTokens.id, revokedAt: schema.apiTokens.revokedAt });

    if (!revoked) {
      throw notFound('Token no encontrado', 'TOKEN_NOT_FOUND');
    }

    return reply.status(200).send({ ok: true, id: revoked.id, revokedAt: revoked.revokedAt });
  });
}
