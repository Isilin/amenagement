import { and, desc, eq, sql } from 'drizzle-orm';

import type { Db } from '../../db/client.js';
import { plan } from '../../db/schema.js';
import type { PlanDocument } from './plan.schema.js';

type PlanRow = typeof plan.$inferSelect;

export type SaveResult =
  | { readonly status: 'saved'; readonly plan: PlanRow }
  | { readonly status: 'outdated' }
  | { readonly status: 'missing' };

/** The plans of one person: no query reaches the plans of another owner. */
export const makePlanRepo = (db: Db, owner: string) => {
  const mine = (id: string) => and(eq(plan.id, id), eq(plan.owner, owner));

  const get = async (id: string): Promise<PlanRow | undefined> => {
    const [row] = await db.select().from(plan).where(mine(id));
    return row;
  };

  return {
    list: () =>
      db
        .select()
        .from(plan)
        .where(eq(plan.owner, owner))
        .orderBy(desc(plan.updatedAt)),

    get,

    create: async (name: string, document: PlanDocument): Promise<PlanRow> => {
      const [row] = await db
        .insert(plan)
        .values({ owner, name, document })
        .returning();
      return row!;
    },

    /** Saves only over the revision the change was made from. */
    save: async (
      id: string,
      revision: number,
      change: { name?: string; document?: PlanDocument },
    ): Promise<SaveResult> => {
      const [row] = await db
        .update(plan)
        .set({
          ...change,
          revision: sql`${plan.revision} + 1`,
          updatedAt: sql`now()`,
        })
        .where(and(mine(id), eq(plan.revision, revision)))
        .returning();
      if (row) return { status: 'saved', plan: row };
      return { status: (await get(id)) ? 'outdated' : 'missing' };
    },

    remove: async (id: string): Promise<boolean> => {
      const rows = await db
        .delete(plan)
        .where(mine(id))
        .returning({ id: plan.id });
      return rows.length > 0;
    },
  };
};

export type PlanRepo = ReturnType<typeof makePlanRepo>;
