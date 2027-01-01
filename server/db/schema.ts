import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

import type { PlanDocument } from '../feature/plan/plan.schema.js';

/** Open sessions. Only a hash of the token is kept. */
export const session = pgTable('session', {
  tokenHash: text('token_hash').primaryKey(),
  email: text('email').notNull(),
  /** Not used any more: it held the name given by Google. */
  name: text('name'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

/** A flat plan: its rooms and its furniture, saved as one document. */
export const plan = pgTable(
  'plan',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Email of the owner, in lower case. */
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    document: jsonb('document').$type<PlanDocument>().notNull(),
    /** Grows with each save: a save from an outdated copy is refused. */
    revision: integer('revision').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('plan_owner_idx').on(table.owner)],
);
