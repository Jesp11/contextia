import { z } from 'zod';
import {
  DEPLOYMENT_ENVIRONMENTS,
  EVIDENCE_TYPES,
  ORIGIN_ENVIRONMENTS,
  PROJECT_ROLES,
  RECORD_REVIEW_STATUSES,
  RECORD_TYPES,
  REVIEW_ACTIONS,
  STORY_STATUSES,
} from './enums.js';
import { detectSecretInText, findSecretInUnknown } from './hygiene.js';

const slugRegex = /^[a-z0-9][a-z0-9-_]{1,62}[a-z0-9]$/;
const ctxCodeRegex = /^CTX-\d+$/i;
const fbCodeRegex = /^FB-\d+$/i;

export const projectSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(slugRegex, 'El slug debe ser lowercase alfanumérico con guiones o guiones bajos');

export const recordCodeSchema = z
  .string()
  .trim()
  .regex(ctxCodeRegex, 'El código debe tener formato CTX-<número>');

export const feedbackCodeSchema = z
  .string()
  .trim()
  .regex(fbCodeRegex, 'El código debe tener formato FB-<número>');

function addTextSecretIssue(
  ctx: z.RefinementCtx,
  value: string,
  fieldName: string,
): void {
  const secret = detectSecretInText(value);
  if (secret) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [fieldName],
      message: `Posible credencial detectada en ${fieldName} (${secret}). No guardes secretos en Contextia.`,
    });
  }
}

// Auth & Tokens
export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
});

export const registerUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
});

export const createApiTokenSchema = z.object({
  name: z.string().trim().min(2).max(100),
  scopes: z.array(z.enum(['mcp:read', 'mcp:write'])).min(1).default(['mcp:read', 'mcp:write']),
  expires_in_days: z.number().int().min(1).max(365).optional(),
});

export const updateNotificationPrefsSchema = z.object({
  email_on_deviation: z.boolean().optional(),
  email_on_release_alert: z.boolean().optional(),
});

// Projects & Members
export const createProjectSchema = z.object({
  slug: projectSlugSchema,
  name: z.string().trim().min(2).max(120),
  github_repo: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'Formato esperado: owner/repo')
    .optional(),
  branch_env_map: z
    .record(z.string().min(1), z.enum(DEPLOYMENT_ENVIRONMENTS))
    .default({ develop: 'dev', staging: 'qa', main: 'prod' }),
});

export const addProjectMemberSchema = z.object({
  email: z.string().trim().email(),
  role: z.enum(PROJECT_ROLES),
});

// Stories & CAs
export const caInputSchema = z.object({
  ca_code: z.string().trim().min(1).max(32),
  original_text: z.string().trim().min(1).max(4000),
});

export const ingestStorySpecSchema = z.object({
  project_slug: projectSlugSchema,
  code: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().min(1).max(20000),
  ca_list: z.array(caInputSchema).min(1),
  technical_notes: z.string().trim().max(20000).optional(),
  external_id: z.string().trim().max(120).optional(),
  external_url: z.string().trim().url().max(500).optional(),
  status: z.enum(STORY_STATUSES).optional(),
});

export const getStoryContextSchema = z.object({
  project_slug: projectSlugSchema,
  story_code: z.string().trim().min(1).max(64),
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS).optional(),
  include_superseded: z.boolean().default(false),
});

// Context Records & Evidence
export const evidenceInputSchema = z.object({
  evidence_type: z.enum(EVIDENCE_TYPES),
  reference_value: z.string().trim().min(1).max(500),
  line_range: z.string().trim().max(64).optional(),
  note: z.string().trim().max(1000).optional(),
});

export const recordContextEventSchema = z
  .object({
    project_slug: projectSlugSchema,
    story_code: z.string().trim().min(1).max(64),
    ca_code: z.string().trim().min(1).max(32).optional(),
    record_type: z.enum(RECORD_TYPES),
    origin_environment: z.enum(ORIGIN_ENVIRONMENTS),
    module_name: z.string().trim().min(1).max(120),
    summary: z.string().trim().min(5).max(1000),
    expected_behavior: z.string().trim().max(4000).optional(),
    actual_behavior: z.string().trim().min(5).max(4000),
    rationale: z.string().trim().min(5).max(4000),
    env_conditions: z.record(z.unknown()).optional(),
    evidences: z.array(evidenceInputSchema).default([]),
    agent_identifier: z.string().trim().max(100).optional(),
    requires_po_review: z.boolean().optional(),
    supersedes_record_code: recordCodeSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.record_type === 'deviation' && !data.expected_behavior) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expected_behavior'],
        message: 'expected_behavior es obligatorio cuando record_type es deviation',
      });
    }

    addTextSecretIssue(ctx, data.rationale, 'rationale');

    if (data.env_conditions) {
      const envSecret = findSecretInUnknown(data.env_conditions, 'env_conditions');
      if (envSecret) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['env_conditions'],
          message: `Posible credencial detectada en env_conditions (${envSecret}). No guardes secretos en Contextia.`,
        });
      }
    }
  });

export const searchContextHistorySchema = z.object({
  project_slug: projectSlugSchema,
  query: z.string().trim().min(1).max(500),
  story_code: z.string().trim().min(1).max(64).optional(),
  module_name: z.string().trim().min(1).max(120).optional(),
  file_path: z.string().trim().min(1).max(500).optional(),
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS).optional(),
  only_active: z.boolean().default(true),
  limit: z.number().int().min(1).max(50).default(10),
});

export const listRecordsQuerySchema = z.object({
  review_status: z.enum(RECORD_REVIEW_STATUSES).optional(),
  record_type: z.enum(RECORD_TYPES).optional(),
  story_code: z.string().trim().max(64).optional(),
  environment: z.enum(DEPLOYMENT_ENVIRONMENTS).optional(),
  q: z.string().trim().max(500).optional(),
  include_superseded: z.coerce.boolean().default(false),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

// Reviews & Feedback
export const listPendingFeedbackSchema = z.object({
  project_slug: projectSlugSchema.optional(),
  story_code: z.string().trim().min(1).max(64).optional(),
  only_mine: z.boolean().default(true),
});

export const createReviewActionSchema = z.object({
  action: z.enum(REVIEW_ACTIONS),
  comment: z.string().trim().min(1).max(4000),
});

export const resolveReviewFeedbackSchema = z
  .object({
    project_slug: projectSlugSchema,
    feedback_code: feedbackCodeSchema,
    resolution_note: z.string().trim().min(3).max(4000),
    resolution_record_code: recordCodeSchema.optional(),
  })
  .superRefine((data, ctx) => {
    addTextSecretIssue(ctx, data.resolution_note, 'resolution_note');
  });

// PR Linking
export const linkPrToRecordsSchema = z.object({
  project_slug: projectSlugSchema,
  pr_number: z.number().int().positive(),
  pr_url: z.string().trim().url().max(500),
  record_codes: z.array(recordCodeSchema).min(1),
  head_branch: z.string().trim().min(1).max(255).optional(),
  base_branch: z.string().trim().min(1).max(255).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterUserInput = z.infer<typeof registerUserSchema>;
export type CreateApiTokenInput = z.infer<typeof createApiTokenSchema>;
export type UpdateNotificationPrefsInput = z.infer<typeof updateNotificationPrefsSchema>;
export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;
export type CaInput = z.infer<typeof caInputSchema>;
export type IngestStorySpecInput = z.infer<typeof ingestStorySpecSchema>;
export type GetStoryContextInput = z.infer<typeof getStoryContextSchema>;
export type EvidenceInput = z.infer<typeof evidenceInputSchema>;
export type RecordContextEventInput = z.infer<typeof recordContextEventSchema>;
export type SearchContextHistoryInput = z.infer<typeof searchContextHistorySchema>;
export type ListRecordsQueryInput = z.infer<typeof listRecordsQuerySchema>;
export type ListPendingFeedbackInput = z.infer<typeof listPendingFeedbackSchema>;
export type CreateReviewActionInput = z.infer<typeof createReviewActionSchema>;
export type ResolveReviewFeedbackInput = z.infer<typeof resolveReviewFeedbackSchema>;
export type LinkPrToRecordsInput = z.infer<typeof linkPrToRecordsSchema>;
