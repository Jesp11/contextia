import { linkPrToRecordsSchema, projectSlugSchema } from '@contextia/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeAuthGuard } from '../auth/guards.js';
import type { ContextiaDb } from '../db/index.js';
import { linkPrToRecords } from '../services/prs.service.js';

const slugParamsSchema = z.object({
  slug: projectSlugSchema,
});

export function registerPrRoutes(app: FastifyInstance, db: ContextiaDb): void {
  const requireAuth = makeAuthGuard(db);

  app.post(
    '/api/v1/projects/:slug/prs/link',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug } = slugParamsSchema.parse(request.params);
      const body = request.body && typeof request.body === 'object' ? request.body : {};
      const input = linkPrToRecordsSchema.parse({ ...body, project_slug: slug });
      const result = await linkPrToRecords(db, request.authUser!, input);
      return reply.status(200).send(result);
    },
  );
}
