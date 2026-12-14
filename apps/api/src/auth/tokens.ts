import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';

export const API_TOKEN_PREFIX = 'ctx_live_';

export interface GeneratedApiToken {
  plainToken: string;
  tokenPrefix: string;
  tokenHash: string;
}

/** Hashes a raw `ctx_live_...` token with `TOKEN_PEPPER` using SHA-256. */
export function hashApiToken(rawToken: string, pepper = config.TOKEN_PEPPER): string {
  return createHash('sha256').update(`${pepper}:${rawToken}`).digest('hex');
}

/** Generates a new personal MCP API token along with its display prefix and SHA-256 hash. */
export function generateApiToken(pepper = config.TOKEN_PEPPER): GeneratedApiToken {
  const randomPart = randomBytes(32).toString('base64url');
  const plainToken = `${API_TOKEN_PREFIX}${randomPart}`;
  const tokenPrefix = plainToken.slice(0, 14);
  const tokenHash = hashApiToken(plainToken, pepper);
  return { plainToken, tokenPrefix, tokenHash };
}
