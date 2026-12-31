import { createMiddleware } from 'hono/factory';

import { unauthorized } from '../../platform/http-errors.js';
import type { Sessions, User } from './session.js';

/** Route middleware: 401 without a session, else `c.var.user`. */
export const makeSignedIn = (sessions: Sessions) =>
  createMiddleware<{ Variables: { user: User } }>(async (c, next) => {
    const user = await sessions.read(c);
    if (!user) throw unauthorized('Connectez-vous pour continuer.');
    c.set('user', user);
    await next();
  });

export type SignedIn = ReturnType<typeof makeSignedIn>;
