import type { AddProjectMemberInput, CreateProjectInput } from '@contextia/shared';
import { asc, eq } from 'drizzle-orm';
import { assertAdmin, type AuthUser, resolveProjectAccess } from '../auth/guards.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { conflict, notFound } from '../errors.js';

export async function listProjects(db: ContextiaDb, user: AuthUser) {
  if (user.globalRole === 'admin') {
    const allProjects = await db
      .select()
      .from(schema.projects)
      .orderBy(asc(schema.projects.name));

    const memberships = await db
      .select({
        projectId: schema.projectMembers.projectId,
        role: schema.projectMembers.role,
      })
      .from(schema.projectMembers)
      .where(eq(schema.projectMembers.userId, user.id));

    const roleByProject = new Map(memberships.map((m) => [m.projectId, m.role]));
    return allProjects.map((p) => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      githubRepo: p.githubRepo,
      branchEnvMap: p.branchEnvMap,
      role: roleByProject.get(p.id) ?? ('po' as const),
      createdAt: p.createdAt,
    }));
  }

  return db
    .select({
      id: schema.projects.id,
      slug: schema.projects.slug,
      name: schema.projects.name,
      githubRepo: schema.projects.githubRepo,
      branchEnvMap: schema.projects.branchEnvMap,
      role: schema.projectMembers.role,
      createdAt: schema.projects.createdAt,
    })
    .from(schema.projectMembers)
    .innerJoin(schema.projects, eq(schema.projectMembers.projectId, schema.projects.id))
    .where(eq(schema.projectMembers.userId, user.id))
    .orderBy(asc(schema.projects.name));
}

export async function createProject(db: ContextiaDb, user: AuthUser, input: CreateProjectInput) {
  assertAdmin(user);

  const [existing] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(eq(schema.projects.slug, input.slug))
    .limit(1);

  if (existing) {
    throw conflict(`El proyecto '${input.slug}' ya existe`, 'PROJECT_SLUG_EXISTS');
  }

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(schema.projects)
      .values({
        slug: input.slug,
        name: input.name,
        githubRepo: input.github_repo ?? null,
        branchEnvMap: input.branch_env_map,
      })
      .returning();

    if (!created) {
      throw new Error('Failed to insert project');
    }

    await tx
      .insert(schema.projectMembers)
      .values({
        projectId: created.id,
        userId: user.id,
        role: 'po',
      })
      .onConflictDoNothing();

    return {
      id: created.id,
      slug: created.slug,
      name: created.name,
      githubRepo: created.githubRepo,
      branchEnvMap: created.branchEnvMap,
      createdAt: created.createdAt,
    };
  });
}

export async function getProjectDetail(db: ContextiaDb, user: AuthUser, projectSlug: string) {
  const { project, effectiveRole } = await resolveProjectAccess(db, user, projectSlug);

  const members = await db
    .select({
      userId: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      role: schema.projectMembers.role,
    })
    .from(schema.projectMembers)
    .innerJoin(schema.users, eq(schema.projectMembers.userId, schema.users.id))
    .where(eq(schema.projectMembers.projectId, project.id))
    .orderBy(asc(schema.users.name));

  return {
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      githubRepo: project.githubRepo,
      branchEnvMap: project.branchEnvMap,
      createdAt: project.createdAt,
    },
    effectiveRole,
    members,
  };
}

export async function upsertProjectMember(
  db: ContextiaDb,
  user: AuthUser,
  projectSlug: string,
  input: AddProjectMemberInput,
) {
  const { project } = await resolveProjectAccess(db, user, projectSlug, ['po', 'tech_lead']);
  const normalizedEmail = input.email.toLowerCase();

  const [targetUser] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
    })
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);

  if (!targetUser) {
    throw notFound(`Usuario '${normalizedEmail}' no encontrado`, 'USER_NOT_FOUND');
  }

  await db
    .insert(schema.projectMembers)
    .values({
      projectId: project.id,
      userId: targetUser.id,
      role: input.role,
    })
    .onConflictDoUpdate({
      target: [schema.projectMembers.projectId, schema.projectMembers.userId],
      set: { role: input.role },
    });

  return {
    projectSlug: project.slug,
    userId: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    role: input.role,
  };
}
