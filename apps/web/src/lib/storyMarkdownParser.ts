export interface ParsedCaDraft {
  ca_code: string;
  original_text: string;
}

export interface ParsedStoryDraft {
  code: string;
  title: string;
  description: string;
  technical_notes: string;
  external_id: string;
  external_url: string;
  ca_list: ParsedCaDraft[];
}

const HEADING_CODE_RE = /^#\s+([A-Z0-9][A-Z0-9_-]{1,31})\s*(?:[-–—:]|\|)\s*(.+)$/i;
const EXTERNAL_ID_RE = /^(?:\*\*)?(?:external[-_ ]?id|ticket|jira|id externo)(?:\*\*)?\s*:\s*(.+)$/i;
const EXTERNAL_URL_RE = /^(?:\*\*)?(?:external[-_ ]?url|url|enlace)(?:\*\*)?\s*:\s*(https?:\/\/\S+)$/i;
const SECTION_RE = /^#{2,3}\s+(.+)$/;
const CA_HEADING_RE = /^###\s+(CA-\d+)\s*[-–—:]?\s*(.*)$/i;
const CA_BULLET_RE = /^(?:[-*]|\d+[.)])\s+(?:\*\*)?(CA-\d+)\s*(?:\*\*)?\s*[-–—:]?\s*(?:\*\*)?\s*(.+)$/i;
const PLAIN_BULLET_RE = /^(?:[-*]|\d+[.)])\s+(.+)$/;

function normalizeCaCode(raw: string): string {
  const match = /^CA-(\d+)$/i.exec(raw.trim());
  if (!match?.[1]) return raw.trim().toUpperCase();
  const num = Number.parseInt(match[1], 10);
  return `CA-${String(num).padStart(2, '0')}`;
}

function classifySection(heading: string): 'description' | 'ca' | 'technical_notes' | 'other' {
  const lower = heading.toLowerCase();
  if (lower.includes('criterio') || lower === 'ca' || lower === 'cas' || lower.includes('acceptance')) {
    return 'ca';
  }
  if (lower.includes('nota') && (lower.includes('técnica') || lower.includes('tecnica') || lower.includes('tech'))) {
    return 'technical_notes';
  }
  if (lower.includes('descrip') || lower.includes('resumen') || lower.includes('propósito') || lower.includes('proposito')) {
    return 'description';
  }
  return 'other';
}

/** Deterministically parses pasted HU Markdown into an editable draft for `ingest_story_spec`. */
export function parseStoryMarkdown(markdown: string): ParsedStoryDraft {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');

  let code = '';
  let title = '';
  let externalId = '';
  let externalUrl = '';
  const descriptionLines: string[] = [];
  const techNotesLines: string[] = [];
  const caList: ParsedCaDraft[] = [];

  let activeSection: 'preamble' | 'description' | 'ca' | 'technical_notes' | 'other' = 'preamble';
  let pendingCaHeading: { code: string; textParts: string[] } | null = null;
  let autoCaIndex = 1;

  function flushPendingCaHeading() {
    if (!pendingCaHeading) return;
    const text = pendingCaHeading.textParts.join(' ').trim();
    if (text) {
      caList.push({ ca_code: pendingCaHeading.code, original_text: text });
    }
    pendingCaHeading = null;
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!title && line.startsWith('# ') && !line.startsWith('##')) {
      const codeMatch = HEADING_CODE_RE.exec(line);
      if (codeMatch?.[1] && codeMatch[2]) {
        code = codeMatch[1].trim().toUpperCase();
        title = codeMatch[2].trim();
      } else {
        title = line.replace(/^#\s+/, '').trim();
      }
      continue;
    }

    const extIdMatch = EXTERNAL_ID_RE.exec(line);
    if (extIdMatch?.[1] && (activeSection === 'preamble' || !externalId)) {
      externalId = extIdMatch[1].trim();
      continue;
    }

    const extUrlMatch = EXTERNAL_URL_RE.exec(line);
    if (extUrlMatch?.[1] && (activeSection === 'preamble' || !externalUrl)) {
      externalUrl = extUrlMatch[1].trim();
      continue;
    }

    const caHeadingMatch = CA_HEADING_RE.exec(line);
    if (caHeadingMatch?.[1]) {
      flushPendingCaHeading();
      activeSection = 'ca';
      pendingCaHeading = {
        code: normalizeCaCode(caHeadingMatch[1]),
        textParts: caHeadingMatch[2] ? [caHeadingMatch[2].trim()] : [],
      };
      continue;
    }

    const sectionMatch = SECTION_RE.exec(line);
    if (sectionMatch?.[1]) {
      flushPendingCaHeading();
      activeSection = classifySection(sectionMatch[1]);
      continue;
    }

    if (activeSection === 'ca' && pendingCaHeading) {
      if (line.length > 0) {
        pendingCaHeading.textParts.push(line);
      }
      continue;
    }

    const explicitCaMatch = CA_BULLET_RE.exec(line);
    if (explicitCaMatch?.[1] && explicitCaMatch[2]) {
      caList.push({
        ca_code: normalizeCaCode(explicitCaMatch[1]),
        original_text: explicitCaMatch[2].replace(/^\*\*\s*/, '').trim(),
      });
      continue;
    }

    if (activeSection === 'ca') {
      const plainBullet = PLAIN_BULLET_RE.exec(line);
      if (plainBullet?.[1]) {
        caList.push({
          ca_code: `CA-${String(autoCaIndex++).padStart(2, '0')}`,
          original_text: plainBullet[1].trim(),
        });
        continue;
      }
    }

    if (activeSection === 'technical_notes') {
      if (line.length > 0 || techNotesLines.length > 0) {
        techNotesLines.push(rawLine.trimEnd());
      }
      continue;
    }

    if (activeSection === 'description' || activeSection === 'preamble') {
      if (line.length > 0 || descriptionLines.length > 0) {
        descriptionLines.push(rawLine.trimEnd());
      }
    }
  }

  flushPendingCaHeading();

  return {
    code,
    title,
    description: descriptionLines.join('\n').trim(),
    technical_notes: techNotesLines.join('\n').trim(),
    external_id: externalId,
    external_url: externalUrl,
    ca_list: caList,
  };
}
