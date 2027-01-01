import { serve } from '@hono/node-server';
import { mkdir } from 'node:fs/promises';

import { createApp } from './app.js';
import { checkDatabase } from './db/client.js';
import { makeTries } from './feature/auth/password.js';
import { makeSessions } from './feature/auth/session.js';
import { makePlanRepo } from './feature/plan/plan.repo.js';
import { makePgliteDb } from './testing/pglite.js';

/**
 * API for local work and the end-to-end tests: Postgres runs in the process
 * (PGlite), and the password is the one below. Plans are kept in `.data/`, or in
 * memory with DATA_DIR=memory. Never deployed.
 */
const PORT = Number(process.env.PORT ?? 3001);
const DATA_DIR = process.env.DATA_DIR ?? '.data/pg';
const account = {
  email: 'local@amenagement.invalid',
  password: 'amenagement',
};

if (DATA_DIR !== 'memory') await mkdir(DATA_DIR, { recursive: true });
const { db } = await makePgliteDb(DATA_DIR === 'memory' ? undefined : DATA_DIR);

const app = createApp({
  account,
  sessions: makeSessions(db, account),
  tries: makeTries(),
  origin: undefined,
  plansOf: (email) => makePlanRepo(db, email),
  checkDatabase: () => checkDatabase(db),
});

serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, ({ port }) => {
  // oxlint-disable-next-line no-console -- local server log
  console.log(`Local API listening on port ${port}`);
});
