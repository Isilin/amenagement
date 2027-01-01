import { and, eq, gt, lt } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createHmac, randomBytes } from 'node:crypto';

import type { Db } from '../../db/client.js';
import { session } from '../../db/schema.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_MS = 60 * DAY_MS;
const COOKIE = 'amenagement_session';

export interface User {
  readonly email: string;
}

/** The one account of the app: its plans belong to this address. */
export interface Account extends User {
  readonly password: string;
}

/** HTTPS, directly or behind the proxy. */
const isSecure = (c: Context): boolean =>
  (c.req.header('x-forwarded-proto') ?? new URL(c.req.url).protocol).startsWith(
    'https',
  );

const writeCookie = (c: Context, token: string, expires: Date) =>
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure(c),
    path: '/',
    expires,
  });

/** Sessions in the database, 60 days after the last visit. */
export const makeSessions = (db: Db, { email, password }: Account) => {
  // Keyed with the password: a new password signs every device out.
  const hash = (token: string) =>
    createHmac('sha256', password).update(token).digest('hex');

  return {
    open: async (c: Context): Promise<void> => {
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + SESSION_MS);
      await db.delete(session).where(lt(session.expiresAt, new Date()));
      await db
        .insert(session)
        .values({ email, tokenHash: hash(token), expiresAt });
      writeCookie(c, token, expiresAt);
    },

    /** Who is signed in. */
    read: async (c: Context): Promise<User | null> => {
      const token = getCookie(c, COOKIE);
      if (!token) return null;
      const tokenHash = hash(token);
      const [row] = await db
        .select()
        .from(session)
        .where(
          and(
            eq(session.tokenHash, tokenHash),
            gt(session.expiresAt, new Date()),
          ),
        );
      if (!row || row.email !== email) return null;
      if (row.expiresAt.getTime() - Date.now() < SESSION_MS - DAY_MS) {
        const expiresAt = new Date(Date.now() + SESSION_MS);
        await db
          .update(session)
          .set({ expiresAt })
          .where(eq(session.tokenHash, tokenHash));
        writeCookie(c, token, expiresAt);
      }
      return { email };
    },

    close: async (c: Context): Promise<void> => {
      const token = getCookie(c, COOKIE);
      if (token) {
        await db.delete(session).where(eq(session.tokenHash, hash(token)));
      }
      deleteCookie(c, COOKIE, { path: '/', secure: isSecure(c) });
    },
  };
};

export type Sessions = ReturnType<typeof makeSessions>;
