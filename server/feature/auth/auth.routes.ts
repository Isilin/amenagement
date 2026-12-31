import { createRoute, z } from '@hono/zod-openapi';
import { generateCodeVerifier, generateState } from 'arctic';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';

import { errorResponses } from '../../platform/http-errors.js';
import {
  featureRouter,
  jsonContent,
  middlewares,
} from '../../platform/router.js';
import type { SignedIn } from './auth.guard.js';
import type { GoogleOAuth, GoogleProfile } from './google.js';
import { isSecure, type Sessions } from './session.js';

export interface AuthDeps {
  /** Null when AUTH_GOOGLE_ID is not set. */
  readonly google: GoogleOAuth | null;
  readonly sessions: Sessions;
  readonly allowedEmails: ReadonlySet<string>;
  /** APP_ORIGIN, else the origin of the request. */
  readonly origin: string | undefined;
  /** Address signed in without Google: the local API and the tests only. */
  readonly localUser?: string;
}

const Me = z
  .object({ email: z.string(), name: z.string().nullable() })
  .openapi('Me');

/** Cookies of the round trip to Google, for ten minutes. */
const FLOW = { state: 'oauth_state', verifier: 'oauth_verifier' } as const;
const CALLBACK_PATH = '/api/auth/callback/google';

const setFlowCookie = (c: Context, name: string, value: string) =>
  setCookie(c, name, value, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure(c),
    path: '/api/auth',
    maxAge: 10 * 60,
  });

const requestOrigin = (c: Context, origin: string | undefined): string => {
  if (origin) return origin;
  const url = new URL(c.req.url);
  const proto =
    c.req.header('x-forwarded-proto')?.split(',')[0]?.trim() ??
    url.protocol.replace(':', '');
  return `${proto}://${c.req.header('x-forwarded-host') ?? url.host}`;
};

/** Back to the sign-in page, which explains the failure. */
const failed = (c: Context, reason: 'config' | 'denied' | 'google') =>
  c.redirect(`/?erreur=${reason}`, 302);

export const authRoutes = (
  { google, sessions, allowedEmails, origin, localUser }: AuthDeps,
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

  const signOut = createRoute({
    method: 'post',
    path: '/auth/logout',
    operationId: 'signOut',
    tags: ['auth'],
    responses: { 204: { description: 'Signed out' } },
  });

  const router = featureRouter()
    .openapi(me, (c) => c.json(c.var.user, 200))
    .openapi(signOut, async (c) => {
      await sessions.close(c);
      return c.body(null, 204);
    });

  // Pages of the browser, not calls of the front: left out of the OpenAPI.
  router.get('/auth/login', async (c) => {
    if (localUser) {
      await sessions.open(c, { email: localUser, name: 'Essai local' });
      return c.redirect('/', 302);
    }
    if (!google) return failed(c, 'config');
    const state = generateState();
    const verifier = generateCodeVerifier();
    setFlowCookie(c, FLOW.state, state);
    setFlowCookie(c, FLOW.verifier, verifier);
    const redirectUri = `${requestOrigin(c, origin)}${CALLBACK_PATH}`;
    return c.redirect(
      google.authorizationUrl(redirectUri, state, verifier).toString(),
      302,
    );
  });

  router.get('/auth/callback/google', async (c) => {
    if (!google) return failed(c, 'config');
    const state = getCookie(c, FLOW.state);
    const verifier = getCookie(c, FLOW.verifier);
    for (const name of Object.values(FLOW)) {
      deleteCookie(c, name, { path: '/api/auth', secure: isSecure(c) });
    }
    const code = c.req.query('code');
    if (!code || !state || !verifier || c.req.query('state') !== state) {
      return failed(c, 'google');
    }

    let profile: GoogleProfile;
    try {
      profile = await google.exchange(
        `${requestOrigin(c, origin)}${CALLBACK_PATH}`,
        code,
        verifier,
      );
    } catch (error) {
      // oxlint-disable-next-line no-console -- server log
      console.error('Google sign-in failed:', error);
      return failed(c, 'google');
    }

    const email = profile.email?.toLowerCase();
    if (!email || !profile.email_verified || !allowedEmails.has(email)) {
      return failed(c, 'denied');
    }
    await sessions.open(c, { email, name: profile.name ?? null });
    return c.redirect('/', 302);
  });

  return router;
};
