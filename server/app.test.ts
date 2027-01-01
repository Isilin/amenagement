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
import { makeTries } from './feature/auth/password.js';
import { makeSessions } from './feature/auth/session.js';
import { makePlanRepo } from './feature/plan/plan.repo.js';
import { readAccount } from './platform/config.js';
import { makePgliteDb } from './testing/pglite.js';

const ORIGIN = 'https://plan.test';
const ANNE = 'anne@example.com';
const BOB = 'bob@example.com';
const PASSWORD = 'correct horse battery';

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

const appOf = (
  email: string,
  more: Partial<Deps> = {},
  password = PASSWORD,
) => {
  const account = { email, password };
  return createApp({
    account,
    sessions: makeSessions(database.db, account),
    tries: makeTries(),
    origin: ORIGIN,
    plansOf: (owner) => makePlanRepo(database.db, owner),
    checkDatabase: async () => {},
    ...more,
  });
};

type App = ReturnType<typeof appOf>;

const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0]!)
    .filter((cookie) => !cookie.endsWith('='))
    .join('; ');

const login = (app: App, password: string, address = '203.0.113.1') =>
  app.request(`${ORIGIN}/api/auth/login`, {
    method: 'POST',
    headers: {
      origin: ORIGIN,
      'content-type': 'application/json',
      'x-forwarded-for': address,
    },
    body: JSON.stringify({ password }),
  });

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

/** The app of someone, signed in. */
const signedInto = async (app: App) =>
  callWith(app, cookiesOf(await login(app, PASSWORD)));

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
    const down = appOf(ANNE, {
      checkDatabase: () => Promise.reject(new Error('down')),
    });
    expect((await down.request('/api/health')).status).toBe(503);
    expect((await appOf(ANNE).request('/api/health')).status).toBe(200);
  });
});

describe('sign-in', () => {
  it('opens with the password, and closes', async () => {
    const call = await signedInto(appOf(ANNE));
    const me = await call('GET', '/auth/me');
    expect(await me.json()).toEqual({ email: ANNE });
    expect((await call('POST', '/auth/logout')).status).toBe(204);
    expect((await call('GET', '/auth/me')).status).toBe(401);
  });

  it('refuses another password', async () => {
    const app = appOf(ANNE);
    for (const wrong of ['x', PASSWORD.toUpperCase(), `${PASSWORD} `]) {
      const response = await login(app, wrong);
      expect(response.status).toBe(401);
      expect(cookiesOf(response)).toBe('');
    }
    expect((await login(app, '')).status).toBe(400);
  });

  it('blocks an address after five wrong passwords, for 15 minutes', async () => {
    let now = 0;
    const app = appOf(ANNE, { tries: makeTries(() => now) });
    for (let i = 0; i < 5; i++) {
      expect((await login(app, 'wrong')).status).toBe(401);
    }
    expect((await login(app, PASSWORD)).status).toBe(429);
    // The first entries of the header come from the visitor: not trusted.
    expect((await login(app, PASSWORD, '8.8.8.8, 203.0.113.1')).status).toBe(
      429,
    );
    expect((await login(app, PASSWORD, '203.0.113.2')).status).toBe(200);
    now = 15 * 60 * 1000;
    expect((await login(app, PASSWORD)).status).toBe(200);
  });

  it('forgets the wrong tries once signed in', async () => {
    const app = appOf(ANNE);
    for (let i = 0; i < 12; i++) {
      const good = i % 4 === 3;
      const response = await login(app, good ? PASSWORD : 'wrong');
      expect(response.status).toBe(good ? 200 : 401);
    }
  });

  it('signs every device out when the password changes', async () => {
    const cookie = cookiesOf(await login(appOf(ANNE), PASSWORD));
    const me = (app: App) => callWith(app, cookie)('GET', '/auth/me');
    expect((await me(appOf(ANNE))).status).toBe(200);
    expect((await me(appOf(ANNE, {}, 'another long one'))).status).toBe(401);
  });

  it('does not start without a real password', () => {
    const env = { APP_OWNER: ' Anne@Example.com ', APP_PASSWORD: PASSWORD };
    expect(readAccount(env)).toEqual({ email: ANNE, password: PASSWORD });
    expect(() => readAccount({ ...env, APP_PASSWORD: '' })).toThrow();
    expect(() => readAccount({ ...env, APP_PASSWORD: 'short' })).toThrow();
    expect(() => readAccount({ ...env, APP_OWNER: undefined })).toThrow();
  });
});

describe('plans', () => {
  it('needs a session', async () => {
    const response = await appOf(ANNE).request('/api/plans');
    expect(response.status).toBe(401);
  });

  it('creates, lists, saves and deletes', async () => {
    const call = await signedInto(appOf(ANNE));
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
    const call = await signedInto(appOf(ANNE));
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
    const anne = await signedInto(appOf(ANNE));
    const { id, revision } = await read(
      await anne('POST', '/plans', { name: 'Chez Anne', document }),
    );
    const bob = await signedInto(appOf(BOB));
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
    const call = await signedInto(appOf(ANNE));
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
    const app = appOf(ANNE);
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
