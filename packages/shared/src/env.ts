import { config } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Load the repo-root .env regardless of cwd. pnpm runs scripts from each
// package's directory, so a bare config() would miss the root .env. dotenv does
// not override variables already set in the real environment (CI still wins).
const here = dirname(fileURLToPath(import.meta.url)); // packages/shared/src
config({ path: resolve(here, '../../../.env') }); // -> <repo-root>/.env
config(); // also honour a .env in the current working directory (fallback)

/**
 * Central, validated environment. Import `env` anywhere instead of reading
 * `process.env` directly. Optional fields keep local dev friction low; the
 * values that MUST exist for a given service are validated at that service's
 * entry point.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  ANTHROPIC_API_KEY: z.string().optional(),

  VOYAGE_API_KEY: z.string().optional(),
  VOYAGE_EMBED_MODEL: z.string().default('voyage-3-large'),
  VOYAGE_EMBED_DIM: z.coerce.number().int().default(1024),

  DATABASE_URL: z
    .string()
    .default('postgresql://pv_app:change_me_locally@localhost:5432/pv'),

  RABBITMQ_URL: z.string().default('amqp://pv:pv@localhost:5672'),
  QDRANT_URL: z.string().default('http://localhost:6333'),

  DOC_STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  DOC_STORAGE_DIR: z.string().default('./.storage'),
  EMAIL_PROVIDER: z.enum(['mock', 'imap', 'gmail', 'msgraph']).default('mock'),
  EMAIL_MAILBOX_FILE: z.string().default('./.mailbox/mailbox.json'),
  NOTIFICATION_DRIVER: z.enum(['log', 'slack', 'teams', 'twilio']).default('log'),

  // --- Real email ingestion (EMAIL_PROVIDER=imap) --------------------------
  // IMAP fetches unread mail; SMTP sends follow-up/notification replies.
  // Most providers (Gmail, Outlook, Yahoo, custom) support both via an
  // app-password — no OAuth app registration required.
  EMAIL_IMAP_HOST: z.string().optional(),
  EMAIL_IMAP_PORT: z.coerce.number().int().default(993),
  EMAIL_IMAP_SECURE: z.string().default('true'), // 'false' to disable TLS
  EMAIL_IMAP_USER: z.string().optional(),
  EMAIL_IMAP_PASSWORD: z.string().optional(),
  EMAIL_IMAP_MAILBOX: z.string().default('INBOX'),

  EMAIL_SMTP_HOST: z.string().optional(),
  EMAIL_SMTP_PORT: z.coerce.number().int().default(465),
  EMAIL_SMTP_SECURE: z.string().default('true'), // 'false' for STARTTLS on 587
  // Defaults to the IMAP user/password if unset (same account, common case).
  EMAIL_SMTP_USER: z.string().optional(),
  EMAIL_SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM_ADDRESS: z.string().optional(),

  ORCHESTRATOR_PORT: z.coerce.number().int().default(7900),
  WEB_PORT: z.coerce.number().int().default(3000),
  NEXT_PUBLIC_API_BASE_URL: z.string().default('http://localhost:7900'),

  AUTH_JWT_SECRET: z.string().default('dev_only_change_me'),

  // --- LLM observability / tracing -----------------------------------------
  // Terminal pipeline logs are always on. These enable exporting traces to an
  // external backend in addition to that. 'both' runs Langfuse + Helicone
  // simultaneously (they don't conflict — one is SDK-based, one is proxy-based).
  OBSERVABILITY_DRIVER: z.enum(['none', 'langfuse', 'helicone', 'both']).default('none'),
  LANGFUSE_PUBLIC_KEY: z.string().optional(),
  LANGFUSE_SECRET_KEY: z.string().optional(),
  LANGFUSE_BASE_URL: z.string().default('https://cloud.langfuse.com'),
  HELICONE_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export const env: Env = EnvSchema.parse(process.env);

/** Assert a required env var exists at a service boundary; throws with a clear message. */
export function requireEnv<K extends keyof Env>(key: K): NonNullable<Env[K]> {
  const value = env[key];
  if (value === undefined || value === null || value === '') {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return value as NonNullable<Env[K]>;
}
