import { defineConfig } from 'drizzle-kit';

/**
 * drizzle-kit config. The canonical DDL lives in infra/db/schema.sql and is
 * applied via `pnpm db:migrate`. This config enables `drizzle-kit studio` /
 * introspection against the running DB for convenience during development.
 */
export default defineConfig({
  schema: './src/schema/tables.ts',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://pv_app:change_me_locally@localhost:5432/pv',
  },
  verbose: true,
  strict: true,
});
