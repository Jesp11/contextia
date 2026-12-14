import {
  getStoryContextSchema,
  ingestStorySpecSchema,
  linkPrToRecordsSchema,
  listPendingFeedbackSchema,
  recordContextEventSchema,
  resolveReviewFeedbackSchema,
  searchContextHistorySchema,
} from '@contextia/shared';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { assertScope, type AuthUser, resolveAuthFromRequest } from '../auth/guards.js';
import type { ContextiaDb } from '../db/index.js';
import { AppError, unauthorized } from '../errors.js';
import type { NotificationProvider } from '../notifications/provider.js';
import { linkPrToRecords } from '../services/prs.service.js';
import { recordContextEvent, searchContextHistory } from '../services/records.service.js';
import { listPendingFeedback, resolveReviewFeedback } from '../services/reviews.service.js';
import { getStoryContext, ingestStorySpec } from '../services/stories.service.js';

export type McpAuthResolver = (
  request: FastifyRequest,
  db: ContextiaDb,
) => Promise<AuthUser | null>;

function okResult(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}

function errorResult(err: unknown) {
  if (err instanceof AppError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: {
              code: err.code,
              message: err.message,
              ...(err.details !== undefined ? { details: err.details } : {}),
            },
          }),
        },
      ],
    };
  }

  if (err instanceof ZodError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: {
              code: 'VALIDATION_ERROR',
              message: err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; '),
            },
          }),
        },
      ],
    };
  }

  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({
          error: {
            code: 'INTERNAL_ERROR',
            message: err instanceof Error ? err.message : 'Unexpected MCP tool error',
          },
        }),
      },
    ],
  };
}

async function runTool(
  user: AuthUser,
  requiredScope: 'mcp:read' | 'mcp:write',
  fn: () => Promise<unknown>,
) {
  try {
    assertScope(user, requiredScope);
    const result = await fn();
    return okResult(result);
  } catch (err) {
    return errorResult(err);
  }
}

export function createContextiaMcpServer(
  db: ContextiaDb,
  notifier: NotificationProvider,
  user: AuthUser,
): McpServer {
  const server = new McpServer({
    name: 'contextia',
    version: '0.1.0',
  });

  server.registerTool(
    'ingest_story_spec',
    {
      description:
        'Crea o actualiza (upsert idempotente) una Historia de Usuario y sus Criterios de Aceptación en Contextia.',
      inputSchema: ingestStorySpecSchema.shape,
    },
    async (args) =>
      runTool(user, 'mcp:write', async () => {
        const input = ingestStorySpecSchema.parse(args);
        return ingestStorySpec(db, user, input);
      }),
  );

  server.registerTool(
    'get_story_context',
    {
      description:
        'Consulta la especificación de una HU, estado de sus CAs, registros activos y despliegues filtrados por entorno.',
      inputSchema: getStoryContextSchema.shape,
    },
    async (args) =>
      runTool(user, 'mcp:read', async () => {
        const input = getStoryContextSchema.parse(args);
        return getStoryContext(db, user, input);
      }),
  );

  server.registerTool(
    'list_pending_feedback',
    {
      description:
        'Lista observaciones pendientes de atender (changes_requested o rejected) emitidas por PO/Líder Técnico.',
      inputSchema: listPendingFeedbackSchema.shape,
    },
    async (args) =>
      runTool(user, 'mcp:read', async () => {
        const input = listPendingFeedbackSchema.parse(args);
        return listPendingFeedback(db, user, input);
      }),
  );

  server.registerTool(
    'search_context_history',
    {
      description:
        'Búsqueda híbrida (filtros exactos + full-text tsvector) sobre decisiones, implementaciones y desviaciones históricas.',
      inputSchema: searchContextHistorySchema.shape,
    },
    async (args) =>
      runTool(user, 'mcp:read', async () => {
        const input = searchContextHistorySchema.parse(args);
        return searchContextHistory(db, user, input);
      }),
  );

  server.registerTool(
    'record_context_event',
    {
      description:
        'Registra una implementación, desviación de CA, hallazgo o decisión arquitectónica asignando código CTX-xx.',
      inputSchema: recordContextEventSchema.innerType().shape,
    },
    async (args) =>
      runTool(user, 'mcp:write', async () => {
        const input = recordContextEventSchema.parse(args);
        return recordContextEvent(db, user, input, notifier);
      }),
  );

  server.registerTool(
    'link_pr_to_records',
    {
      description:
        'Vincula explícitamente uno o más registros CTX-xx con un Pull Request de GitHub para promoción determinista.',
      inputSchema: linkPrToRecordsSchema.shape,
    },
    async (args) =>
      runTool(user, 'mcp:write', async () => {
        const input = linkPrToRecordsSchema.parse(args);
        return linkPrToRecords(db, user, input);
      }),
  );

  server.registerTool(
    'resolve_review_feedback',
    {
      description:
        'Marca una observación FB-xx como resuelta enlazando opcionalmente el nuevo registro CTX-xx y reencolando validación.',
      inputSchema: resolveReviewFeedbackSchema.innerType().shape,
    },
    async (args) =>
      runTool(user, 'mcp:write', async () => {
        const input = resolveReviewFeedbackSchema.parse(args);
        return resolveReviewFeedback(db, user, input, notifier);
      }),
  );

  return server;
}

const defaultMcpAuthResolver: McpAuthResolver = async (request, db) => {
  const user = await resolveAuthFromRequest(request, db);
  if (!user || user.authMethod !== 'token') {
    return null;
  }
  return user;
};

export function registerMcpRoutes(
  app: FastifyInstance,
  db: ContextiaDb,
  notifier: NotificationProvider,
  resolveMcpAuth: McpAuthResolver = defaultMcpAuthResolver,
): void {
  async function authenticateMcp(request: FastifyRequest): Promise<AuthUser> {
    const user = await resolveMcpAuth(request, db);
    if (!user) {
      throw unauthorized('Token Bearer MCP inválido o ausente', 'MCP_UNAUTHORIZED');
    }
    return user;
  }

  app.post('/mcp', async (request, reply) => {
    const user = await authenticateMcp(request);
    const server = createContextiaMcpServer(db, notifier, user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    reply.hijack();
    reply.raw.on('close', () => {
      void transport.close();
      void server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(request.raw, reply.raw, request.body);
  });

  app.get('/mcp', async (request, reply) => {
    await authenticateMcp(request);
    return reply.status(405).send({
      error: {
        code: 'METHOD_NOT_ALLOWED',
        message: 'El servidor MCP opera en modo stateless Streamable HTTP; usa POST /mcp.',
      },
    });
  });

  app.delete('/mcp', async (request, reply) => {
    await authenticateMcp(request);
    return reply.status(405).send({
      error: {
        code: 'METHOD_NOT_ALLOWED',
        message: 'El servidor MCP opera en modo stateless Streamable HTTP; no mantiene sesiones.',
      },
    });
  });
}
