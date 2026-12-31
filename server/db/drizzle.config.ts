import { defineConfig } from 'drizzle-kit';

// pnpm db:generate --name <change>: writes the next migration from the
// changes of schema.ts (offline).
export default defineConfig({
  dialect: 'postgresql',
  schema: './server/db/schema.ts',
  out: './server/db/migrations',
});
