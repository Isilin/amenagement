import { OpenAPIHono } from '@hono/zod-openapi';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';

import { makeSignedIn } from './feature/auth/auth.guard.js';
import { authRoutes, type AuthDeps } from './feature/auth/auth.routes.js';
import type { PlanRepo } from './feature/plan/plan.repo.js';
import { planRoutes } from './feature/plan/plan.routes.js';
import { healthRoutes } from './platform/health.js';
import { isHttpError } from './platform/http-errors.js';
import { unreadableBodyError } from './platform/request-validation.js';

/** Services behind the routes: real ones in production, others in tests. */
export interface Deps extends AuthDeps {
  readonly plansOf: (email: string) => PlanRepo;
  /** Throws when the database is unreachable. */
  readonly checkDatabase: () => Promise<void>;
}

/** HTTP API under /api. Every error has the same body: `{ error, code? }`. */
export const createApp = (deps: Deps) => {
  const signedIn = makeSignedIn(deps.sessions);

  const api = new OpenAPIHono();
  api.use('*', csrf(deps.origin ? { origin: deps.origin } : undefined));
  // Personal answers: never kept by a cache.
  api.use('*', async (c, next) => {
    await next();
    c.res.headers.set('Cache-Control', 'private, no-store');
  });
  api
    .route('/', healthRoutes(deps.checkDatabase))
    .route('/', authRoutes(deps, signedIn))
    .route('/', planRoutes(signedIn, deps.plansOf));

  const app = new OpenAPIHono();
  app.route('/api', api);
  app.all('/api/*', (c) => c.json({ error: 'Introuvable.' }, 404));

  app.onError((error, c) => {
    if (isHttpError(error)) return c.json(error.body, error.status);
    if (error instanceof HTTPException && error.status < 500) {
      if (error.status === 403) return c.json({ error: 'Refusé.' }, 403);
      const invalid = unreadableBodyError(c);
      return c.json(invalid.body, invalid.status);
    }
    // oxlint-disable-next-line no-console -- server log of unexpected errors
    console.error(error);
    return c.json({ error: 'Erreur interne.' }, 500);
  });

  return app;
};

/** The OpenAPI document the client of the front is generated from. */
export const openApiDocument = (app: ReturnType<typeof createApp>) =>
  app.getOpenAPI31Document({
    openapi: '3.1.0',
    info: { title: 'Aménagement API', version: '1' },
  });
