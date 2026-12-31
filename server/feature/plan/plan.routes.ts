import { createRoute } from '@hono/zod-openapi';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';

import type { plan } from '../../db/schema.js';
import {
  conflict,
  errorResponses,
  HttpError,
  notFound,
} from '../../platform/http-errors.js';
import {
  featureRouter,
  jsonBody,
  jsonContent,
  middlewares,
} from '../../platform/router.js';
import type { SignedIn } from '../auth/auth.guard.js';
import type { PlanRepo } from './plan.repo.js';
import {
  NewPlan,
  Plan,
  PlanChange,
  PlanParams,
  PlanSummary,
} from './plan.schema.js';

type PlanRow = typeof plan.$inferSelect;

const toPlan = (row: PlanRow) => ({
  id: row.id,
  name: row.name,
  revision: row.revision,
  updatedAt: row.updatedAt.toISOString(),
  document: row.document,
});

const missing = () => notFound('Ce plan n’existe pas ou plus.');

export const planRoutes = (
  signedIn: SignedIn,
  plansOf: (email: string) => PlanRepo,
) => {
  const guard = middlewares(
    signedIn,
    bodyLimit({
      maxSize: 2 * 1024 * 1024,
      onError: () => {
        throw new HttpError(400, 'Ce plan est trop lourd.');
      },
    }),
  );

  const list = createRoute({
    method: 'get',
    path: '/plans',
    operationId: 'listPlans',
    tags: ['plans'],
    middleware: guard,
    responses: {
      200: jsonContent(z.array(PlanSummary), 'The plans, latest first'),
      ...errorResponses(401),
    },
  });

  const create = createRoute({
    method: 'post',
    path: '/plans',
    operationId: 'createPlan',
    tags: ['plans'],
    middleware: guard,
    request: { body: jsonBody(NewPlan) },
    responses: {
      201: jsonContent(Plan, 'The new plan'),
      ...errorResponses(400, 401),
    },
  });

  const get = createRoute({
    method: 'get',
    path: '/plans/{id}',
    operationId: 'getPlan',
    tags: ['plans'],
    middleware: guard,
    request: { params: PlanParams },
    responses: {
      200: jsonContent(Plan, 'The plan'),
      ...errorResponses(400, 401, 404),
    },
  });

  const save = createRoute({
    method: 'patch',
    path: '/plans/{id}',
    operationId: 'savePlan',
    tags: ['plans'],
    middleware: guard,
    request: { params: PlanParams, body: jsonBody(PlanChange) },
    responses: {
      200: jsonContent(Plan, 'The saved plan'),
      ...errorResponses(400, 401, 404, 409),
    },
  });

  const remove = createRoute({
    method: 'delete',
    path: '/plans/{id}',
    operationId: 'deletePlan',
    tags: ['plans'],
    middleware: guard,
    request: { params: PlanParams },
    responses: {
      204: { description: 'Deleted' },
      ...errorResponses(400, 401, 404),
    },
  });

  return featureRouter()
    .openapi(list, async (c) => {
      const rows = await plansOf(c.var.user.email).list();
      return c.json(
        rows.map((row) => ({
          id: row.id,
          name: row.name,
          updatedAt: row.updatedAt.toISOString(),
          outline: row.document.rooms.map((room) => room.points),
          itemCount: row.document.items.length,
        })),
        200,
      );
    })
    .openapi(create, async (c) => {
      const { name, document } = c.req.valid('json');
      const row = await plansOf(c.var.user.email).create(name, document);
      return c.json(toPlan(row), 201);
    })
    .openapi(get, async (c) => {
      const row = await plansOf(c.var.user.email).get(c.req.valid('param').id);
      if (!row) throw missing();
      return c.json(toPlan(row), 200);
    })
    .openapi(save, async (c) => {
      const { revision, ...change } = c.req.valid('json');
      const result = await plansOf(c.var.user.email).save(
        c.req.valid('param').id,
        revision,
        change,
      );
      if (result.status === 'missing') throw missing();
      if (result.status === 'outdated') {
        throw conflict('Ce plan a été modifié ailleurs.', 'OUTDATED');
      }
      return c.json(toPlan(result.plan), 200);
    })
    .openapi(remove, async (c) => {
      const removed = await plansOf(c.var.user.email).remove(
        c.req.valid('param').id,
      );
      if (!removed) throw missing();
      return c.body(null, 204);
    });
};
