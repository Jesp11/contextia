import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { ContextiaDb } from '../db/index.js';

export type HealthProbe = () => Promise<void>;

export function registerHealthRoutes(
  app: FastifyInstance,
  db: ContextiaDb,
  probeDb?: HealthProbe,
): void {
  const checkDb: HealthProbe =
    probeDb ??
    (async () => {
      await db.execute(sql`SELECT 1`);
    });

  app.get('/health', async (_request, reply) => {
    try {
      await checkDb();
      return reply.status(200).send({
        status: 'ok',
        database: 'up',
        timestamp: new Date().toISOString(),
      });
    } catch {
      return reply.status(503).send({
        status: 'degraded',
        database: 'down',
        timestamp: new Date().toISOString(),
      });
    }
  });
}
