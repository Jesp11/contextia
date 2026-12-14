import { randomBytes, scryptSync } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { config } from '../config.js';
import { closeDb, db, schema } from './index.js';

function hashBootstrapPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

async function seed(): Promise<void> {
  console.log('[db:seed] Running idempotent seed...');

  let [admin] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, config.BOOTSTRAP_ADMIN_EMAIL.toLowerCase()));

  if (!admin) {
    [admin] = await db
      .insert(schema.users)
      .values({
        name: config.BOOTSTRAP_ADMIN_NAME,
        email: config.BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
        passwordHash: hashBootstrapPassword(config.BOOTSTRAP_ADMIN_PASSWORD),
        globalRole: 'admin',
      })
      .returning();
    console.log(`[db:seed] Created bootstrap admin user: ${config.BOOTSTRAP_ADMIN_EMAIL}`);
  } else {
    console.log(`[db:seed] Bootstrap admin already exists: ${admin.email}`);
  }

  let [project] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.slug, 'demo-project'));

  if (!project) {
    [project] = await db
      .insert(schema.projects)
      .values({
        slug: 'demo-project',
        name: 'Demo Project',
        branchEnvMap: { develop: 'dev', staging: 'qa', main: 'prod' },
      })
      .returning();
    console.log('[db:seed] Created demo-project');
  }

  if (admin && project) {
    await db
      .insert(schema.projectMembers)
      .values({
        projectId: project.id,
        userId: admin.id,
        role: 'po',
      })
      .onConflictDoNothing();

    const existingStories = await db
      .select({ id: schema.stories.id })
      .from(schema.stories)
      .where(eq(schema.stories.projectId, project.id))
      .limit(1);

    if (existingStories.length === 0) {
      const [story] = await db
        .insert(schema.stories)
        .values({
          projectId: project.id,
          code: 'DEMO-01',
          title: 'Historia de demostración inicial',
          description: 'Historia semilla para validar flujo MCP y Web UI en desarrollo.',
          status: 'open',
        })
        .returning();

      if (story) {
        await db.insert(schema.caItems).values([
          {
            storyId: story.id,
            caCode: 'CA-01',
            originalText: 'El sistema debe exponer /health con estado de base de datos.',
          },
          {
            storyId: story.id,
            caCode: 'CA-02',
            originalText: 'Los agentes MCP deben autenticarse con Bearer token personal.',
          },
        ]);
        console.log('[db:seed] Created sample story DEMO-01 with 2 CAs');
      }
    }
  }

  console.log('[db:seed] Done.');
}

seed()
  .catch((err) => {
    console.error('[db:seed] Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
