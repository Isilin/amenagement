import { sql } from 'drizzle-orm';
import { drizzle, type NodePgQueryResultHKT } from 'drizzle-orm/node-postgres';
import type { PgDatabase } from 'drizzle-orm/pg-core';
import pg from 'pg';

import { migrate } from './migrate.js';
import * as schema from './schema.js';

/** node-postgres in production, PGlite locally and in tests. */
export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;

/** The health check must fail fast on an unreachable host. */
const CONNECTION_TIMEOUT_MS = 5_000;

export const makeNodeDb = (url: string): Db => {
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  // An idle client that loses its connection must not crash the process.
  pool.on('error', (error) => {
    // oxlint-disable-next-line no-console -- server log
    console.error('Idle database client error:', error.message);
  });
  return drizzle(pool, { schema });
};

/** Applies the pending migrations of `dir` on a dedicated connection. */
export const migrateDatabase = async (
  url: string,
  dir: string,
): Promise<ReadonlyArray<string>> => {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  });
  await client.connect();
  try {
    return await migrate(
      {
        query: (text, params) => client.query(text, params as Array<unknown>),
        exec: (text) => client.query(text),
      },
      dir,
    );
  } finally {
    await client.end();
  }
};

/** Throws when the database is unreachable or not migrated. */
export const checkDatabase = async (db: Db): Promise<void> => {
  await db.execute(sql`select 1 from ${schema.plan} limit 1`);
};
