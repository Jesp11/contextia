import { addProjectMemberSchema, createProjectSchema, projectSlugSchema } from '@contextia/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { makeAuthGuard } from '../auth/guards.js';
import type { ContextiaDb } from '../db/index.js';
import {
  createProject,
  getProjectDetail,
  listProjects,
  upsertProjectMember,
} from '../services/projects.service.js';

const slugParamsSchema = z.object({
  slug: projectSlugSchema,
});

export function registerProjectRoutes(app: FastifyInstance, db: ContextiaDb): void {
  const requireAuth = makeAuthGuard(db);

  app.get('/api/v1/projects', { preHandler: requireAuth }, async (request, reply) => {
    const projects = await listProjects(db, request.authUser!);
    return reply.status(200).send({ projects });
  });

  app.post('/api/v1/projects', { preHandler: requireAuth }, async (request, reply) => {
    const input = createProjectSchema.parse(request.body);
    const project = await createProject(db, request.authUser!, input);
    return reply.status(201).send({ project });
  });

  app.get('/api/v1/projects/:slug', { preHandler: requireAuth }, async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const detail = await getProjectDetail(db, request.authUser!, slug);
    return reply.status(200).send(detail);
  });

  app.post('/api/v1/projects/:slug/members', { preHandler: requireAuth }, async (request, reply) => {
    const { slug } = slugParamsSchema.parse(request.params);
    const input = addProjectMemberSchema.parse(request.body);
    const member = await upsertProjectMember(db, request.authUser!, slug, input);
    return reply.status(200).send({ member });
  });
}
