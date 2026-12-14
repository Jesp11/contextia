import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { signSessionToken, verifySessionToken } from '../auth/cookies.js';
import { API_TOKEN_PREFIX, generateApiToken, hashApiToken } from '../auth/tokens.js';

describe('auth password hashing', () => {
  it('verifies matching password and rejects wrong or malformed hashes', () => {
    const hash = hashPassword('super-secret-pass!');
    assert.ok(hash.includes(':'));
    assert.equal(verifyPassword('super-secret-pass!', hash), true);
    assert.equal(verifyPassword('wrong-password', hash), false);
    assert.equal(verifyPassword('super-secret-pass!', 'malformed'), false);
    assert.equal(verifyPassword('super-secret-pass!', null), false);
  });

  it('produces unique salts for identical passwords', () => {
    const h1 = hashPassword('same-password');
    const h2 = hashPassword('same-password');
    assert.notEqual(h1, h2);
  });
});

describe('auth session cookies', () => {
  const secret = 'test-session-secret-with-at-least-32-chars';

  it('signs and verifies valid session tokens', () => {
    const nowMs = 1_700_000_000_000;
    const token = signSessionToken('user-123', { secret, ttlSeconds: 3600, nowMs });
    const verified = verifySessionToken(token, { secret, nowMs: nowMs + 1000 });
    assert.deepEqual(verified, {
      sub: 'user-123',
      exp: Math.floor(nowMs / 1000) + 3600,
    });
  });

  it('rejects tampered, wrong-secret, or expired session tokens', () => {
    const nowMs = 1_700_000_000_000;
    const token = signSessionToken('user-123', { secret, ttlSeconds: 60, nowMs });
    const tampered = `${token.slice(0, -1)}X`;

    assert.equal(verifySessionToken(tampered, { secret, nowMs }), null);
    assert.equal(verifySessionToken(token, { secret: 'other-secret-that-is-32-chars!!', nowMs }), null);
    assert.equal(verifySessionToken(token, { secret, nowMs: nowMs + 61_000 }), null);
    assert.equal(verifySessionToken(undefined, { secret, nowMs }), null);
  });
});

describe('auth api tokens', () => {
  const pepper = 'test-token-pepper-with-at-least-32-chars';

  it('generates ctx_live_ tokens with deterministic SHA-256 hash', () => {
    const generated = generateApiToken(pepper);
    assert.ok(generated.plainToken.startsWith(API_TOKEN_PREFIX));
    assert.equal(generated.tokenPrefix, generated.plainToken.slice(0, 14));
    assert.equal(generated.tokenHash.length, 64);
    assert.equal(hashApiToken(generated.plainToken, pepper), generated.tokenHash);
    assert.notEqual(hashApiToken(generated.plainToken, 'different-pepper'), generated.tokenHash);
  });
});
