import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vite-plus/test';

import { createApp, type Deps } from './app.js';
import { plan, session } from './db/schema.js';
import type { GoogleProfile } from './feature/auth/google.js';
import { makeSessions } from './feature/auth/session.js';
import { makePlanRepo } from './feature/plan/plan.repo.js';
import { makePgliteDb } from './testing/pglite.js';

const ORIGIN = 'https://plan.test';
const ANNE = 'anne@example.com';
const BOB = 'bob@example.com';

const document = {
  version: 2,
  north: 0,
  ceiling: 250,
  rooms: [
    {
      id: 'a',
      name: 'Salon',
      type: 'sejour',
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 300 },
        { x: 0, y: 300 },
      ],
      openings: [],
    },
  ],
  items: [],
};

let database: Awaited<ReturnType<typeof makePgliteDb>>;
/** What the fake Google answers. */
let profile: GoogleProfile;

const appWith = (more: Partial<Deps> = {}, allowed = new Set([ANNE, BOB])) =>
  createApp({
    google: {
      authorizationUrl: (redirectUri, state) =>
        new URL(
          `https://google.test/auth?${new URLSearchParams({ redirectUri, state }).toString()}`,
        ),
      exchange: async (_redirectUri, code) => {
        if (code !== 'good') throw new Error('bad code');
        return profile;
      },
    },
    sessions: makeSessions(database.db, allowed),
    allowedEmails: allowed,
    origin: ORIGIN,
    plansOf: (email) => makePlanRepo(database.db, email),
    checkDatabase: async () => {},
    ...more,
  });

type App = ReturnType<typeof appWith>;

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0]!)
    .filter((cookie) => !cookie.endsWith('='))
    .join('; ');

/** Goes through Google, and returns the answer of the callback. */
const callback = async (app: App, code = 'good', state?: string) => {
  const login = await app.request(`${ORIGIN}/api/auth/login`);
  const google = new URL(login.headers.get('location')!);
  const query = new URLSearchParams({
    code,
    state: state ?? google.searchParams.get('state')!,
  });
  return app.request(`${ORIGIN}/api/auth/callback/google?${query.toString()}`, {
    headers: { cookie: cookiesOf(login) },
  });
};

/** Calls the API with the cookies of someone. */
const callWith =
  (app: App, cookie: string) =>
  (method: string, path: string, body?: unknown) =>
    app.request(`${ORIGIN}/api${path}`, {
      method,
      headers: {
        cookie,
        origin: ORIGIN,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });

const sessionOf = async (app: App, email: string) => {
  profile = { email, email_verified: true, name: 'Test' };
  return cookiesOf(await callback(app));
};

const signIn = async (app: App, email: string) =>
  callWith(app, await sessionOf(app, email));

const read = async (response: Response) =>
  (await response.json()) as { id: string; revision: number };

beforeAll(async () => {
  database = await makePgliteDb();
}, 30_000);
afterAll(() => database.close());
beforeEach(async () => {
  await database.db.delete(plan);
  await database.db.delete(session);
});

describe('health', () => {
  it('answers 503 when the database is unreachable', async () => {
    const down = appWith({
      checkDatabase: () => Promise.reject(new Error('down')),
    });
    expect((await down.request('/api/health')).status).toBe(503);
    expect((await appWith().request('/api/health')).status).toBe(200);
  });
});

describe('sign-in', () => {
  it('lets a known address in, and out', async () => {
    const app = appWith();
    const call = await signIn(app, 'Anne@Example.com');
    const me = await call('GET', '/auth/me');
    expect(await me.json()).toEqual({ email: ANNE, name: 'Test' });
    expect((await call('POST', '/auth/logout')).status).toBe(204);
    expect((await call('GET', '/auth/me')).status).toBe(401);
  });

  it('refuses other addresses, and unverified ones', async () => {
    const app = appWith();
    for (const other of [
      { email: 'eve@example.com', email_verified: true },
      { email: ANNE, email_verified: false },
      { email: ANNE },
    ]) {
      profile = other;
      const response = await callback(app);
      expect(response.headers.get('location')).toBe('/?erreur=denied');
      expect(cookiesOf(response)).toBe('');
    }
  });

  it('refuses a callback that did not start here', async () => {
    const app = appWith();
    profile = { email: ANNE, email_verified: true };
    const forged = await callback(app, 'good', 'other');
    expect(forged.headers.get('location')).toBe('/?erreur=google');
    const refused = await callback(app, 'bad');
    expect(refused.headers.get('location')).toBe('/?erreur=google');
  });

  it('signs out an address taken off the list', async () => {
    const cookie = await sessionOf(appWith(), ANNE);
    const me = (app: App) => callWith(app, cookie)('GET', '/auth/me');
    expect((await me(appWith())).status).toBe(200);
    expect((await me(appWith({}, new Set([BOB])))).status).toBe(401);
  });

  it('says when Google is not configured', async () => {
    const response = await appWith({ google: null }).request('/api/auth/login');
    expect(response.headers.get('location')).toBe('/?erreur=config');
  });
});

describe('plans', () => {
  it('needs a session', async () => {
    const response = await appWith().request('/api/plans');
    expect(response.status).toBe(401);
  });

  it('creates, lists, saves and deletes', async () => {
    const call = await signIn(appWith(), ANNE);
    const created = await call('POST', '/plans', {
      name: 'Chez moi',
      document,
    });
    expect(created.status).toBe(201);
    const { id, revision } = await read(created);

    const list = await (await call('GET', '/plans')).json();
    expect(list).toEqual([
      expect.objectContaining({
        id,
        name: 'Chez moi',
        itemCount: 0,
        outline: [document.rooms[0]!.points],
      }),
    ]);

    const saved = await call('PATCH', `/plans/${id}`, {
      revision,
      document: { ...document, north: 90 },
    });
    expect(await saved.json()).toMatchObject({
      name: 'Chez moi',
      revision: revision + 1,
      document: { north: 90 },
    });

    expect((await call('DELETE', `/plans/${id}`)).status).toBe(204);
    expect((await call('GET', `/plans/${id}`)).status).toBe(404);
  });

  it('does not overwrite a newer version', async () => {
    const call = await signIn(appWith(), ANNE);
    const { id, revision } = await read(
      await call('POST', '/plans', { name: 'Chez moi', document }),
    );
    await call('PATCH', `/plans/${id}`, { revision, name: 'Un' });
    const late = await call('PATCH', `/plans/${id}`, {
      revision,
      name: 'Deux',
    });
    expect(late.status).toBe(409);
    expect(await late.json()).toMatchObject({ code: 'OUTDATED' });
    expect(await (await call('GET', `/plans/${id}`)).json()).toMatchObject({
      name: 'Un',
    });
  });

  it('hides the plans of other people', async () => {
    const app = appWith();
    const anne = await signIn(app, ANNE);
    const { id, revision } = await read(
      await anne('POST', '/plans', { name: 'Chez Anne', document }),
    );
    const bob = await signIn(app, BOB);
    expect(await (await bob('GET', '/plans')).json()).toEqual([]);
    for (const response of [
      await bob('GET', `/plans/${id}`),
      await bob('PATCH', `/plans/${id}`, { revision, name: 'À moi' }),
      await bob('DELETE', `/plans/${id}`),
    ]) {
      expect(response.status).toBe(404);
    }
    expect((await anne('GET', `/plans/${id}`)).status).toBe(200);
  });

  it('refuses what is not a plan', async () => {
    const call = await signIn(appWith(), ANNE);
    for (const body of [
      {},
      { name: '', document },
      { name: 'x', document: { ...document, version: 1 } },
      {
        name: 'x',
        document: {
          ...document,
          rooms: [{ ...document.rooms[0], points: [{ x: 0, y: 0 }] }],
        },
      },
    ]) {
      expect((await call('POST', '/plans', body)).status).toBe(400);
    }
  });

  it('refuses a call from another site', async () => {
    const app = appWith();
    await signIn(app, ANNE);
    const response = await app.request(`${ORIGIN}/api/auth/logout`, {
      method: 'POST',
      headers: {
        origin: 'https://evil.test',
        'content-type': 'application/x-www-form-urlencoded',
      },
    });
    expect(response.status).toBe(403);
  });
});
