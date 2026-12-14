import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../app.js';
import { closeDb } from '../db/index.js';

describe('HTTP health and auth guards', () => {
  after(async () => {
    await closeDb();
  });

  it('returns 200 on GET /health when DB probe succeeds', async () => {
    const app = await buildApp({
      healthProbe: async () => {},
      logger: false,
    });

    try {
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 200);
      const body = res.json() as { status: string; database: string; timestamp: string };
      assert.equal(body.status, 'ok');
      assert.equal(body.database, 'up');
      assert.ok(body.timestamp);
    } finally {
      await app.close();
    }
  });

  it('returns 503 on GET /health when DB probe fails', async () => {
    const app = await buildApp({
      healthProbe: async () => {
        throw new Error('DB down');
      },
      logger: false,
    });

    try {
      const res = await app.inject({ method: 'GET', url: '/health' });
      assert.equal(res.statusCode, 503);
      const body = res.json() as { status: string; database: string };
      assert.equal(body.status, 'degraded');
      assert.equal(body.database, 'down');
    } finally {
      await app.close();
    }
  });

  it('rejects unauthenticated requests to protected REST and MCP routes with 401', async () => {
    const app = await buildApp({
      healthProbe: async () => {},
      resolveMcpAuth: async () => null,
      logger: false,
    });

    try {
      const [projectsRes, tokensRes, mcpRes] = await Promise.all([
        app.inject({ method: 'GET', url: '/api/v1/projects' }),
        app.inject({ method: 'GET', url: '/api/v1/tokens' }),
        app.inject({
          method: 'POST',
          url: '/mcp',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          payload: {
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: {
              protocolVersion: '2025-03-26',
              capabilities: {},
              clientInfo: { name: 'test-client', version: '1.0.0' },
            },
          },
        }),
      ]);

      for (const res of [projectsRes, tokensRes, mcpRes]) {
        assert.equal(res.statusCode, 401);
        const body = res.json() as { error: { code: string; message: string } };
        assert.ok(body.error.code);
        assert.ok(body.error.message);
      }
    } finally {
      await app.close();
    }
  });
});
