import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { config } from '../config.js';
import * as schema from './schema.js';

const { Pool } = pg;

export type ContextiaDb = NodePgDatabase<typeof schema>;

export function createDbPool(connectionString = config.DATABASE_URL): pg.Pool {
  return new Pool({ connectionString });
}

export const pool = createDbPool();
export const db: ContextiaDb = drizzle(pool, { schema });

export async function closeDb(): Promise<void> {
  await pool.end();
}

export { schema };
