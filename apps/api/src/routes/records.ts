import {
  listRecordsQuerySchema,
  projectSlugSchema,
  recordCodeSchema,
  recordContextEventSchema,
} from '@contextia/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeAuthGuard } from '../auth/guards.js';
import type { ContextiaDb } from '../db/index.js';
import type { NotificationProvider } from '../notifications/provider.js';
import {
  getRecordDetail,
  listRecords,
  recordContextEvent,
} from '../services/records.service.js';

const slugParamsSchema = z.object({
  slug: projectSlugSchema,
});

const recordParamsSchema = z.object({
  slug: projectSlugSchema,
  recordCode: recordCodeSchema,
});

export function registerRecordRoutes(
  app: FastifyInstance,
  db: ContextiaDb,
  notifier: NotificationProvider,
): void {
  const requireAuth = makeAuthGuard(db);

  app.post(
    '/api/v1/projects/:slug/records',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug } = slugParamsSchema.parse(request.params);
      const body = request.body && typeof request.body === 'object' ? request.body : {};
      const input = recordContextEventSchema.parse({ ...body, project_slug: slug });
      const result = await recordContextEvent(db, request.authUser!, input, notifier);
      return reply.status(201).send(result);
    },
  );

  app.get(
    '/api/v1/projects/:slug/records',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug } = slugParamsSchema.parse(request.params);
      const query = listRecordsQuerySchema.parse(request.query);
      const records = await listRecords(db, request.authUser!, slug, query);
      return reply.status(200).send({ records });
    },
  );

  app.get(
    '/api/v1/projects/:slug/records/:recordCode',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { slug, recordCode } = recordParamsSchema.parse(request.params);
      const detail = await getRecordDetail(db, request.authUser!, slug, recordCode);
      return reply.status(200).send(detail);
    },
  );
}
