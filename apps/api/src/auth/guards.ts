import type { GlobalRole, ProjectRole } from '@contextia/shared';
import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { FastifyRequest } from 'fastify';
import { type ContextiaDb, schema } from '../db/index.js';
import { forbidden, notFound, unauthorized } from '../errors.js';
import { SESSION_COOKIE_NAME, verifySessionToken } from './cookies.js';
import { API_TOKEN_PREFIX, hashApiToken } from './tokens.js';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  globalRole: GlobalRole;
  authMethod: 'session' | 'token';
  scopes: string[];
}

export interface ProjectAccessContext {
  project: typeof schema.projects.$inferSelect;
  effectiveRole: ProjectRole;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

/** Resolves an `AuthUser` from `Authorization: Bearer ctx_live_...` or `ctx_session` cookie. */
export async function resolveAuthFromRequest(
  request: FastifyRequest,
  db: ContextiaDb,
): Promise<AuthUser | null> {
  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (!rawToken.startsWith(API_TOKEN_PREFIX)) {
      return null;
    }

    const tokenHash = hashApiToken(rawToken);
    const now = new Date();
    const rows = await db
      .select({
        tokenId: schema.apiTokens.id,
        scopes: schema.apiTokens.scopes,
        userId: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        globalRole: schema.users.globalRole,
      })
      .from(schema.apiTokens)
      .innerJoin(schema.users, eq(schema.apiTokens.userId, schema.users.id))
      .where(
        and(
          eq(schema.apiTokens.tokenHash, tokenHash),
          isNull(schema.apiTokens.revokedAt),
          or(isNull(schema.apiTokens.expiresAt), gt(schema.apiTokens.expiresAt, now)),
        ),
      )
      .limit(1);

    const match = rows[0];
    if (!match) return null;

    // Non-blocking audit update
    void db
      .update(schema.apiTokens)
      .set({ lastUsedAt: now })
      .where(eq(schema.apiTokens.id, match.tokenId))
      .catch(() => {});

    return {
      id: match.userId,
      name: match.name,
      email: match.email,
      globalRole: match.globalRole,
      authMethod: 'token',
      scopes: match.scopes,
    };
  }

  const cookieToken = request.cookies[SESSION_COOKIE_NAME];
  const session = verifySessionToken(cookieToken);
  if (!session) return null;

  const [user] = await db
    .select({
      id: schema.users.id,
      name: schema.users.name,
      email: schema.users.email,
      globalRole: schema.users.globalRole,
    })
    .from(schema.users)
    .where(eq(schema.users.id, session.sub))
    .limit(1);

  if (!user) return null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    globalRole: user.globalRole,
    authMethod: 'session',
    scopes: ['mcp:read', 'mcp:write'],
  };
}

export function makeAuthGuard(db: ContextiaDb) {
  return async function requireAuth(request: FastifyRequest): Promise<void> {
    const user = await resolveAuthFromRequest(request, db);
    if (!user) {
      throw unauthorized();
    }
    request.authUser = user;
  };
}

export function makeSessionGuard(db: ContextiaDb) {
  return async function requireSessionAuth(request: FastifyRequest): Promise<void> {
    const user = await resolveAuthFromRequest(request, db);
    if (!user || user.authMethod !== 'session') {
      throw unauthorized('Se requiere sesión web activa');
    }
    request.authUser = user;
  };
}

export function assertAdmin(user: AuthUser): void {
  if (user.globalRole !== 'admin') {
    throw forbidden('Esta acción requiere rol admin');
  }
}

export function assertScope(user: AuthUser, scope: 'mcp:read' | 'mcp:write'): void {
  if (!user.scopes.includes(scope)) {
    throw forbidden(`El token no cuenta con el permiso requerido (${scope})`, 'INSUFFICIENT_SCOPE');
  }
}

export async function resolveProjectAccess(
  db: ContextiaDb,
  user: AuthUser,
  projectSlug: string,
  allowedRoles?: readonly ProjectRole[],
): Promise<ProjectAccessContext> {
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.slug, projectSlug))
    .limit(1);

  if (!project) {
    throw notFound(`Proyecto '${projectSlug}' no encontrado`, 'PROJECT_NOT_FOUND');
  }

  const [membership] = await db
    .select()
    .from(schema.projectMembers)
    .where(
      and(
        eq(schema.projectMembers.projectId, project.id),
        eq(schema.projectMembers.userId, user.id),
      ),
    )
    .limit(1);

  if (!membership) {
    if (user.globalRole === 'admin') {
      return { project, effectiveRole: 'po' };
    }
    throw forbidden(`No eres miembro del proyecto '${projectSlug}'`);
  }

  if (allowedRoles && user.globalRole !== 'admin' && !allowedRoles.includes(membership.role)) {
    throw forbidden(
      `Se requiere rol ${allowedRoles.join(' o ')} en '${projectSlug}' (rol actual: ${membership.role})`,
    );
  }

  return { project, effectiveRole: membership.role };
}
