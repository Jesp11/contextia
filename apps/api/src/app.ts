import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { config } from './config.js';
import { db as defaultDb, type ContextiaDb } from './db/index.js';
import { AppError } from './errors.js';
import { type McpAuthResolver, registerMcpRoutes } from './mcp/server.js';
import { createNotificationProvider, type NotificationProvider } from './notifications/index.js';
import { registerAuthRoutes } from './routes/auth.js';
import { type HealthProbe, registerHealthRoutes } from './routes/health.js';
import { registerProjectRoutes } from './routes/projects.js';
import { registerPrRoutes } from './routes/prs.js';
import { registerRecordRoutes } from './routes/records.js';
import { registerReviewRoutes } from './routes/reviews.js';
import { registerStoryRoutes } from './routes/stories.js';
import { registerTokenRoutes } from './routes/tokens.js';

export interface BuildAppOptions {
  db?: ContextiaDb;
  healthProbe?: HealthProbe;
  notificationProvider?: NotificationProvider;
  resolveMcpAuth?: McpAuthResolver;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const db = options.db ?? defaultDb;
  const notifier = options.notificationProvider ?? createNotificationProvider(db);
  const app = Fastify({
    logger: options.logger ?? config.NODE_ENV !== 'test',
  });

  await app.register(cors, {
    origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((o) => o.trim()),
    credentials: true,
  });

  await app.register(cookie);

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
    }

    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
          details: err.flatten(),
        },
      });
    }

    const statusCode =
      typeof (err as { statusCode?: unknown }).statusCode === 'number'
        ? (err as { statusCode: number }).statusCode
        : 500;

    if (statusCode >= 500) {
      app.log.error(err);
    }

    return reply.status(statusCode).send({
      error: {
        code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
        message:
          statusCode >= 500
            ? 'Error interno del servidor'
            : err instanceof Error
              ? err.message
              : 'Request error',
      },
    });
  });

  registerHealthRoutes(app, db, options.healthProbe);
  registerAuthRoutes(app, db);
  registerTokenRoutes(app, db);
  registerProjectRoutes(app, db);
  registerStoryRoutes(app, db);
  registerRecordRoutes(app, db, notifier);
  registerReviewRoutes(app, db, notifier);
  registerPrRoutes(app, db);
  registerMcpRoutes(app, db, notifier, options.resolveMcpAuth);

  return app;
}
