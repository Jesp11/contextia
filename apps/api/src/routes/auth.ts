import {
  loginSchema,
  registerUserSchema,
  updateNotificationPrefsSchema,
} from '@contextia/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  DEFAULT_SESSION_TTL_SECONDS,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from '../auth/cookies.js';
import { makeAuthGuard, resolveAuthFromRequest } from '../auth/guards.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { config } from '../config.js';
import { type ContextiaDb, schema } from '../db/index.js';
import { conflict, forbidden, unauthorized } from '../errors.js';

function setSessionCookie(reply: FastifyReply, userId: string): void {
  const token = signSessionToken(userId);
  const isSecure = config.NODE_ENV === 'production' && config.APP_BASE_URL.startsWith('https://');
  reply.setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: isSecure,
    maxAge: DEFAULT_SESSION_TTL_SECONDS,
  });
}

export function registerAuthRoutes(app: FastifyInstance, db: ContextiaDb): void {
  const requireAuth = makeAuthGuard(db);

  app.post('/api/v1/auth/register', async (request, reply) => {
    const input = registerUserSchema.parse(request.body);
    const normalizedEmail = input.email.toLowerCase();

    const existingAny = await db.select({ id: schema.users.id }).from(schema.users).limit(1);
    const isFirstUser = existingAny.length === 0;

    if (!isFirstUser && !config.ALLOW_SELF_REGISTER) {
      const caller = await resolveAuthFromRequest(request, db);
      if (!caller || caller.globalRole !== 'admin') {
        throw forbidden('El registro público está deshabilitado; contacta a un administrador');
      }
    }

    const [duplicate] = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, normalizedEmail))
      .limit(1);

    if (duplicate) {
      throw conflict(`Ya existe un usuario con el email ${normalizedEmail}`, 'EMAIL_ALREADY_EXISTS');
    }

    const [created] = await db
      .insert(schema.users)
      .values({
        name: input.name,
        email: normalizedEmail,
        passwordHash: hashPassword(input.password),
        globalRole: isFirstUser ? 'admin' : 'member',
      })
      .returning({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        globalRole: schema.users.globalRole,
        createdAt: schema.users.createdAt,
      });

    if (created && isFirstUser) {
      setSessionCookie(reply, created.id);
    }

    return reply.status(201).send({ user: created });
  });

  app.post('/api/v1/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const normalizedEmail = input.email.toLowerCase();

    const [user] = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, normalizedEmail))
      .limit(1);

    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw unauthorized('Credenciales inválidas', 'INVALID_CREDENTIALS');
    }

    setSessionCookie(reply, user.id);

    return reply.status(200).send({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
      },
    });
  });

  app.post('/api/v1/auth/logout', async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return reply.status(200).send({ ok: true });
  });

  app.get('/api/v1/auth/me', { preHandler: requireAuth }, async (request, reply) => {
    const user = request.authUser!;
    const [[userRow], memberships] = await Promise.all([
      db
        .select({ notificationPrefs: schema.users.notificationPrefs })
        .from(schema.users)
        .where(eq(schema.users.id, user.id))
        .limit(1),
      db
        .select({
          projectId: schema.projects.id,
          slug: schema.projects.slug,
          name: schema.projects.name,
          role: schema.projectMembers.role,
        })
        .from(schema.projectMembers)
        .innerJoin(schema.projects, eq(schema.projectMembers.projectId, schema.projects.id))
        .where(eq(schema.projectMembers.userId, user.id)),
    ]);

    return reply.status(200).send({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        globalRole: user.globalRole,
        authMethod: user.authMethod,
        notificationPrefs: userRow?.notificationPrefs ?? {
          email_on_deviation: true,
          email_on_release_alert: true,
        },
      },
      projects: memberships,
    });
  });

  app.patch(
    '/api/v1/auth/me/notifications',
    { preHandler: requireAuth },
    async (request, reply) => {
      const user = request.authUser!;
      const input = updateNotificationPrefsSchema.parse(request.body);

      const [existing] = await db
        .select({ notificationPrefs: schema.users.notificationPrefs })
        .from(schema.users)
        .where(eq(schema.users.id, user.id))
        .limit(1);

      const merged = {
        email_on_deviation:
          input.email_on_deviation ?? existing?.notificationPrefs?.email_on_deviation ?? true,
        email_on_release_alert:
          input.email_on_release_alert ??
          existing?.notificationPrefs?.email_on_release_alert ??
          true,
      };

      await db
        .update(schema.users)
        .set({ notificationPrefs: merged })
        .where(eq(schema.users.id, user.id));

      return reply.status(200).send({ notificationPrefs: merged });
    },
  );
}
