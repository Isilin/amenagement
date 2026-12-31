import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { fileURLToPath } from 'node:url';

import type { Db } from '../db/client.js';
import { migrate } from '../db/migrate.js';
import * as schema from '../db/schema.js';

const MIGRATIONS_DIR = fileURLToPath(
  new URL('../db/migrations', import.meta.url),
);

/**
 * A Postgres in the process (PGlite), migrated: in memory for the tests, or
 * kept in `dataDir` for local work.
 */
export const makePgliteDb = async (dataDir?: string) => {
  const client = await PGlite.create(dataDir ? { dataDir } : {});
  await migrate(
    {
      query: (text, params) =>
        client.query<Record<string, unknown>>(text, params as Array<unknown>),
      exec: (text) => client.exec(text),
    },
    MIGRATIONS_DIR,
  );
  return {
    db: drizzle(client, { schema }) as unknown as Db,
    close: () => client.close(),
  };
};
