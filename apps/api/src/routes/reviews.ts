import {
  createReviewActionSchema,
  feedbackCodeSchema,
  projectSlugSchema,
  recordCodeSchema,
  resolveReviewFeedbackSchema,
} from '@contextia/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeAuthGuard } from '../auth/guards.js';
import type { ContextiaDb } from '../db/index.js';
import type { NotificationProvider } from '../notifications/provider.js';
import {
  createReviewAction,
  listPendingFeedback,
  resolveReviewFeedback,
} from '../services/reviews.service.js';

const reviewParamsSchema = z.object({
  slug: projectSlugSchema,
  recordCode: recordCodeSchema,
});

const slugParamsSchema = z.object({
  slug: projectSlugSchema,
});

const resolveParamsSchema = z.object({
  slug: projectSlugSchema,
  feedbackCode: feedbackCodeSchema,
});

const pendingFeedbackQuerySchema = z.object({
  project_slug: projectSlugSchema.optional(),
  story_code: z.string().trim().min(1).max(64).optional(),
  only_mine: z.coerce.boolean().default(true),
});

export function registerReviewRoutes(
  app: FastifyInstance,
  db: ContextiaDb,
  notifier: NotificationProvider,
): void {
  const requireAuth = makeAuthGuard(db);

  app.post(
    '/api/v1/projects/:slug/records/:recordCode/reviews',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug, recordCode } = reviewParamsSchema.parse(request.params);
      const input = createReviewActionSchema.parse(request.body);
      const result = await createReviewAction(
        db,
        request.authUser!,
        slug,
        recordCode,
        input,
        notifier,
      );
      return reply.status(201).send(result);
    },
  );

  app.get('/api/v1/feedback/pending', { preHandler: requireAuth }, async (request, reply) => {
    const query = pendingFeedbackQuerySchema.parse(request.query);
    const result = await listPendingFeedback(db, request.authUser!, query);
    return reply.status(200).send(result);
  });

  app.get(
    '/api/v1/projects/:slug/feedback/pending',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug } = slugParamsSchema.parse(request.params);
      const query = pendingFeedbackQuerySchema.parse(request.query);
      const result = await listPendingFeedback(db, request.authUser!, {
        ...query,
        project_slug: slug,
      });
      return reply.status(200).send(result);
    },
  );

  app.post(
    '/api/v1/projects/:slug/feedback/:feedbackCode/resolve',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug, feedbackCode } = resolveParamsSchema.parse(request.params);
      const body = request.body && typeof request.body === 'object' ? request.body : {};
      const input = resolveReviewFeedbackSchema.parse({
        ...body,
        project_slug: slug,
        feedback_code: feedbackCode,
      });
      const result = await resolveReviewFeedback(db, request.authUser!, input, notifier);
      return reply.status(200).send(result);
    },
  );
}
