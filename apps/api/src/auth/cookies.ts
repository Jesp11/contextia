import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export const SESSION_COOKIE_NAME = 'ctx_session';
export const DEFAULT_SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface SessionPayload {
  sub: string;
  exp: number;
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

/** Creates an HMAC-SHA256 signed session token (`payloadB64.sigB64`). */
export function signSessionToken(
  userId: string,
  options: { secret?: string; ttlSeconds?: number; nowMs?: number } = {},
): string {
  const secret = options.secret ?? config.SESSION_SECRET;
  const ttlSeconds = options.ttlSeconds ?? DEFAULT_SESSION_TTL_SECONDS;
  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const payload: SessionPayload = { sub: userId, exp: nowSec + ttlSeconds };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(encoded, secret);
  return `${encoded}.${sig}`;
}

/** Verifies signature and expiration of a signed session token, returning the payload or `null`. */
export function verifySessionToken(
  token: string | undefined,
  options: { secret?: string; nowMs?: number } = {},
): SessionPayload | null {
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (providedSig.includes('.')) return null;

  const secret = options.secret ?? config.SESSION_SECRET;
  const expectedSig = signPayload(encoded, secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as Partial<SessionPayload>;
    if (typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') return null;
    const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
    if (parsed.exp <= nowSec) return null;
    return { sub: parsed.sub, exp: parsed.exp };
  } catch {
    return null;
  }
}
