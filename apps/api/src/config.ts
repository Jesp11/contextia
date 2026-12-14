import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://contextia:contextia_dev_password@127.0.0.1:5432/contextia'),
  APP_BASE_URL: z.string().url().default('http://localhost:8080'),
  CORS_ORIGIN: z.string().default('http://localhost:8080'),
  SESSION_SECRET: z
    .string()
    .min(16)
    .default('dev-session-secret-change-me-32-chars'),
  TOKEN_PEPPER: z
    .string()
    .min(16)
    .default('dev-token-pepper-change-me-32-chars'),
  BOOTSTRAP_ADMIN_NAME: z.string().default('Admin Contextia'),
  BOOTSTRAP_ADMIN_EMAIL: z.string().email().default('admin@contextia.local'),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(8).default('changeme123!'),
  EMAIL_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  EMAIL_FROM: z.string().default('Contextia <no-reply@contextia.local>'),
  SMTP_HOST: z.string().default('127.0.0.1'),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  ALLOW_SELF_REGISTER: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(env);
}

export const config: AppConfig = loadConfig();
