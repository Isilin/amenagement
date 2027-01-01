import { createRoute, z } from '@hono/zod-openapi';
import type { Context } from 'hono';

import {
  errorResponses,
  tooManyRequests,
  unauthorized,
} from '../../platform/http-errors.js';
import {
  featureRouter,
  jsonBody,
  jsonContent,
  middlewares,
} from '../../platform/router.js';
import type { SignedIn } from './auth.guard.js';
import { samePassword, type Tries } from './password.js';
import type { Account, Sessions } from './session.js';

export interface AuthDeps {
  readonly account: Account;
  readonly sessions: Sessions;
  readonly tries: Tries;
  /** APP_ORIGIN, else the origin of the request. */
  readonly origin: string | undefined;
}

const Me = z.object({ email: z.string() }).openapi('Me');

const Credentials = z
  .object({ password: z.string().min(1).max(200) })
  .openapi('Credentials');

/** Address of the visitor. The proxy writes the last entry, not the visitor. */
const addressOf = (c: Context): string =>
  c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'direct';

export const authRoutes = (
  { account, sessions, tries }: AuthDeps,
  signedIn: SignedIn,
) => {
  const me = createRoute({
    method: 'get',
    path: '/auth/me',
    operationId: 'getMe',
    tags: ['auth'],
    middleware: middlewares(signedIn),
    responses: {
      200: jsonContent(Me, 'Who is signed in'),
      ...errorResponses(401),
    },
  });

  const signIn = createRoute({
    method: 'post',
    path: '/auth/login',
    operationId: 'signIn',
    tags: ['auth'],
    request: { body: jsonBody(Credentials) },
    responses: {
      200: jsonContent(Me, 'Signed in'),
      ...errorResponses(400, 401, 429),
    },
  });

  const signOut = createRoute({
    method: 'post',
    path: '/auth/logout',
    operationId: 'signOut',
    tags: ['auth'],
    responses: { 204: { description: 'Signed out' } },
  });

  return featureRouter()
    .openapi(me, (c) => c.json(c.var.user, 200))
    .openapi(signIn, async (c) => {
      const address = addressOf(c);
      if (!tries.take(address)) {
        throw tooManyRequests('Trop d’essais. Réessayez dans 15 minutes.');
      }
      if (!samePassword(c.req.valid('json').password, account.password)) {
        throw unauthorized('Mot de passe incorrect.');
      }
      tries.forget(address);
      await sessions.open(c);
      return c.json({ email: account.email }, 200);
    })
    .openapi(signOut, async (c) => {
      await sessions.close(c);
      return c.body(null, 204);
    });
};
