import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../app.js';
import type { AuthUser } from '../auth/guards.js';
import { closeDb } from '../db/index.js';
import type { NotificationProvider } from '../notifications/provider.js';

const noopNotifier: NotificationProvider = {
  async send() {},
};

const fullScopeUser: AuthUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'MCP Test User',
  email: 'mcp@contextia.local',
  globalRole: 'member',
  authMethod: 'token',
  scopes: ['mcp:read', 'mcp:write'],
};

const readOnlyUser: AuthUser = {
  ...fullScopeUser,
  scopes: ['mcp:read'],
};

const MCP_HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};

describe('MCP Streamable HTTP server', () => {
  after(async () => {
    await closeDb();
  });

  it('handles initialize and lists all 7 Contextia tools', async () => {
    const app = await buildApp({
      healthProbe: async () => {},
      notificationProvider: noopNotifier,
      resolveMcpAuth: async () => fullScopeUser,
      logger: false,
    });

    try {
      const initRes = await app.inject({
        method: 'POST',
        url: '/mcp',
        headers: MCP_HEADERS,
        payload: {
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'contextia-test', version: '1.0.0' },
          },
        },
      });

      assert.equal(initRes.statusCode, 200);
      const initBody = initRes.json() as {
        jsonrpc: string;
        id: number;
        result: { serverInfo: { name: string } };
      };
      assert.equal(initBody.result.serverInfo.name, 'contextia');

      const toolsRes = await app.inject({
        method: 'POST',
        url: '/mcp',
        headers: MCP_HEADERS,
        payload: {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        },
      });

      assert.equal(toolsRes.statusCode, 200);
      const toolsBody = toolsRes.json() as {
        result: { tools: Array<{ name: string }> };
      };
      const names = toolsBody.result.tools.map((t) => t.name).sort();
      assert.deepEqual(names, [
        'get_story_context',
        'ingest_story_spec',
        'link_pr_to_records',
        'list_pending_feedback',
        'record_context_event',
        'resolve_review_feedback',
        'search_context_history',
      ]);
    } finally {
      await app.close();
    }
  });

  it('rejects write tool invocation when token lacks mcp:write scope', async () => {
    const app = await buildApp({
      healthProbe: async () => {},
      notificationProvider: noopNotifier,
      resolveMcpAuth: async () => readOnlyUser,
      logger: false,
    });

    try {
      const callRes = await app.inject({
        method: 'POST',
        url: '/mcp',
        headers: MCP_HEADERS,
        payload: {
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/call',
          params: {
            name: 'record_context_event',
            arguments: {
              project_slug: 'demo-project',
              story_code: 'DEMO-01',
              record_type: 'implementation',
              origin_environment: 'dev',
              module_name: 'auth',
              summary: 'Test implementation summary',
              actual_behavior: 'Implemented auth endpoint',
              rationale: 'Meets specification',
              evidences: [],
            },
          },
        },
      });

      assert.equal(callRes.statusCode, 200);
      const body = callRes.json() as {
        result: { isError?: boolean; content: Array<{ text: string }> };
      };
      assert.equal(body.result.isError, true);
      const payload = JSON.parse(body.result.content[0]?.text ?? '{}') as {
        error: { code: string };
      };
      assert.equal(payload.error.code, 'INSUFFICIENT_SCOPE');
    } finally {
      await app.close();
    }
  });
});
