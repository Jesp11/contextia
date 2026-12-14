import {
  DEPLOYMENT_ENVIRONMENTS,
  ingestStorySpecSchema,
  projectSlugSchema,
} from '@contextia/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeAuthGuard } from '../auth/guards.js';
import type { ContextiaDb } from '../db/index.js';
import { getStoryContext, ingestStorySpec, listStories } from '../services/stories.service.js';

const slugParamsSchema = z.object({
  slug: projectSlugSchema,
});

const storyParamsSchema = z.object({
  slug: projectSlugSchema,
  code: z.string().trim().min(1).max(64),
});

const storyContextQuerySchema = z.object({
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS).optional(),
  include_superseded: z.coerce.boolean().default(false),
});

export function registerStoryRoutes(app: FastifyInstance, db: ContextiaDb): void {
  const requireAuth = makeAuthGuard(db);

  app.post(
    '/api/v1/projects/:slug/stories/ingest',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug } = slugParamsSchema.parse(request.params);
      const body = request.body && typeof request.body === 'object' ? request.body : {};
      const input = ingestStorySpecSchema.parse({ ...body, project_slug: slug });
      const result = await ingestStorySpec(db, request.authUser!, input);
      return reply.status(result.created ? 201 : 200).send(result);
    },
  );

  app.get('/api/v1/projects/:slug/stories', { preHandler: requireAuth }, async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const stories = await listStories(db, request.authUser!, slug);
    return reply.status(200).send({ stories });
  });

  app.get(
    '/api/v1/projects/:slug/stories/:code',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug, code } = storyParamsSchema.parse(request.params);
      const query = storyContextQuerySchema.parse(request.query);
      const context = await getStoryContext(db, request.authUser!, {
        project_slug: slug,
        story_code: code,
        environment: query.environment,
        include_superseded: query.include_superseded,
      });
      return reply.status(200).send(context);
    },
  );
}
