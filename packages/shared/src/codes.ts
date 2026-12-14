const RECORD_CODE_RE = /^CTX-(\d+)$/i;
const FEEDBACK_CODE_RE = /^FB-(\d+)$/i;

/** Formats a sequential project record number as `CTX-<n>`. */
export function formatRecordCode(seqNumber: number): string {
  return `CTX-${seqNumber}`;
}

/** Formats a sequential project feedback number as `FB-<n>`. */
export function formatFeedbackCode(seqNumber: number): string {
  return `FB-${seqNumber}`;
}

/** Parses `CTX-<n>` case-insensitively into a positive integer, or returns `null`. */
export function parseRecordCode(code: string): number | null {
  const match = RECORD_CODE_RE.exec(code.trim());
  if (!match?.[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Parses `FB-<n>` case-insensitively into a positive integer, or returns `null`. */
export function parseFeedbackCode(code: string): number | null {
  const match = FEEDBACK_CODE_RE.exec(code.trim());
  if (!match?.[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
