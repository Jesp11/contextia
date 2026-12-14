interface SecretPattern {
  label: string;
  regex: RegExp;
}

const SECRET_PATTERNS: SecretPattern[] = [
  { label: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: 'GitHub Token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { label: 'GitHub Fine-Grained Token', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { label: 'Contextia API Token', regex: /\bctx_live_[A-Za-z0-9_-]{16,}\b/ },
  { label: 'Stripe Secret Key', regex: /\bsk_(?:live|test)_[A-Za-z0-9]{16,}\b/ },
  { label: 'Slack Token', regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { label: 'Private Key Block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  {
    label: 'Database Connection String with Credentials',
    regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^:\s/]+:[^@\s/]+@[^\s]+/i,
  },
  {
    label: 'Inline Secret Assignment',
    regex: /\b(?:api_?key|secret_?key|access_?token|auth_?token|password|passwd)\s*[:=]\s*["']?[A-Za-z0-9_\-./+=]{16,}["']?/i,
  },
];

/** Returns the matched secret category label if `text` looks like it contains credentials, else `null`. */
export function detectSecretInText(text: string): string | null {
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.regex.test(text)) {
      return pattern.label;
    }
  }
  return null;
}

/** Recursively scans an arbitrary JSON-like value for secret patterns and returns a descriptive hit or `null`. */
export function findSecretInUnknown(value: unknown, path = 'value'): string | null {
  if (typeof value === 'string') {
    const match = detectSecretInText(value);
    return match ? `${match} detected in ${path}` : null;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const found = findSecretInUnknown(value[i], `${path}[${i}]`);
      if (found) return found;
    }
    return null;
  }

  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      const found = findSecretInUnknown(nested, `${path}.${key}`);
      if (found) return found;
    }
  }

  return null;
}
