import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { createApp } from './app.js';
import { checkDatabase, makeNodeDb, migrateDatabase } from './db/client.js';
import { makeGoogle } from './feature/auth/google.js';
import { makeSessions } from './feature/auth/session.js';
import { makePlanRepo } from './feature/plan/plan.repo.js';
import {
  readAllowedEmails,
  readDatabaseUrl,
  readGoogleConfig,
  readOrigin,
} from './platform/config.js';

/**
 * Server of the container (forge): the API under /api, and the built front
 * with a fallback to index.html for its routes.
 */
const PORT = Number(process.env.PORT ?? 3000);
const STATIC_ROOT = process.env.STATIC_ROOT ?? './dist';

const url = readDatabaseUrl();

// Set in the Docker image: pending migrations are applied before serving.
if (process.env.DB_MIGRATE === '1') {
  const applied = await migrateDatabase(
    url,
    process.env.MIGRATIONS_DIR ?? 'server/db/migrations',
  );
  // oxlint-disable-next-line no-console -- server startup log
  console.log(
    applied.length > 0
      ? `Migrations applied: ${applied.join(', ')}`
      : 'Database up to date',
  );
}

const db = makeNodeDb(url);
const google = readGoogleConfig();
const allowedEmails = readAllowedEmails();

const indexHtml = await readFile(join(STATIC_ROOT, 'index.html'), 'utf8').catch(
  () => null,
);

const app = new Hono();
app.use('*', secureHeaders());
app.route(
  '/',
  createApp({
    google: google && makeGoogle(google),
    sessions: makeSessions(db, allowedEmails),
    allowedEmails,
    origin: readOrigin(),
    plansOf: (email) => makePlanRepo(db, email),
    checkDatabase: () => checkDatabase(db),
  }),
);

app.use(
  '*',
  serveStatic({
    root: STATIC_ROOT,
    onFound: (_path, c) => {
      // Hashed file names under /assets never change; the rest revalidates.
      c.header(
        'Cache-Control',
        c.req.path.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      );
    },
  }),
);

// A missing asset (an old chunk after a deploy) answers 404, not HTML.
app.get('*', (c) => {
  if (c.req.path.startsWith('/assets/') || indexHtml === null) {
    return c.notFound();
  }
  c.header('Cache-Control', 'no-cache');
  return c.html(indexHtml);
});

const server = serve({ fetch: app.fetch, port: PORT }, ({ port }) => {
  // oxlint-disable-next-line no-console -- server startup log
  console.log(`Aménagement listening on port ${port}`);
});

// Coolify stops the container with SIGTERM: finish the requests in flight.
const shutdown = () => {
  server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
