import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';

import { starterPlan } from '../model/samples';
import { startAutosave, useSaveStatus, type Autosave } from './autosave';
import {
  cancelLive,
  edit,
  editLive,
  endLive,
  openPlan,
  undo,
  useEditor,
} from './editor';

import { ApiError } from '@/api/fetcher';
import type { Plan, PlanChange } from '@/api/generated/model';

const ID = '8b6f0f0e-0000-4000-8000-000000000000';

/** A server with one plan, that behaves like the real one. */
const fakeServer = () => {
  let plan: Plan = {
    id: ID,
    name: 'Chez moi',
    revision: 1,
    updatedAt: '2026-01-01T00:00:00.000Z',
    document: starterPlan(),
  };
  const put = (change: Partial<Plan>) => {
    plan = { ...plan, ...change, revision: plan.revision + 1 };
    return plan;
  };
  const save = vi.fn(async (_id: string, change: PlanChange) => {
    const { revision, ...rest } = change;
    if (revision !== plan.revision) throw new ApiError(409, {});
    return put(rest);
  });
  return { save, load: async () => plan, put, current: () => plan };
};

let server: ReturnType<typeof fakeServer>;
let autosave: Autosave | undefined;

const open = () => {
  const plan = server.current();
  openPlan('test', plan.name, plan.document);
  autosave = startAutosave(plan, server);
  return autosave;
};
const north = (value: number) => edit((doc) => ({ ...doc, north: value }));
const status = () => useSaveStatus.getState().status;
const wait = (ms = 1000) => vi.advanceTimersByTimeAsync(ms);

const stored = new Map<string, string>();

beforeEach(() => {
  vi.useFakeTimers();
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
  server = fakeServer();
});
afterEach(() => {
  autosave?.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('autosave', () => {
  it('saves once after a run of changes', async () => {
    open();
    north(10);
    north(20);
    expect(status()).toBe('waiting');
    await wait();
    expect(server.save).toHaveBeenCalledTimes(1);
    expect(server.current().document.north).toBe(20);
    expect(status()).toBe('saved');
    expect(stored.size).toBe(0);
  });

  it('waits for the end of a gesture', async () => {
    open();
    editLive({ ...useEditor.getState().doc, north: 45 });
    await wait();
    expect(server.save).not.toHaveBeenCalled();
    endLive();
    await wait();
    expect(server.current().document.north).toBe(45);
  });

  it('tries again when the server is away, without losing anything', async () => {
    open();
    server.save.mockRejectedValueOnce(new TypeError('offline'));
    north(30);
    await wait();
    expect(status()).toBe('failed');
    expect(stored.size).toBe(1);
    await wait(11_000);
    expect(status()).toBe('saved');
    expect(server.current().document.north).toBe(30);
  });

  it('never overwrites a change made elsewhere', async () => {
    const saver = open();
    const elsewhere = { ...server.current().document, north: 90 };
    server.put({ document: elsewhere });
    north(10);
    await wait();
    expect(status()).toBe('conflict');
    expect(server.current().document.north).toBe(90);
    await saver.settle('mine');
    expect(server.current().document.north).toBe(10);
    expect(status()).toBe('saved');
  });

  it('can give up its changes for those of the server', async () => {
    const saver = open();
    server.put({ document: { ...server.current().document, north: 90 } });
    north(10);
    await wait();
    await saver.settle('server');
    expect(useEditor.getState().doc.north).toBe(90);
    expect(stored.size).toBe(0);
  });

  it('understands a save whose answer was lost', async () => {
    open();
    server.save.mockImplementationOnce(async (_id, { document }) => {
      server.put({ document });
      throw new TypeError('connection lost');
    });
    north(10);
    await wait();
    expect(status()).toBe('failed');
    await wait(11_000);
    expect(status()).toBe('saved');
  });

  it('finds the changes of a tab closed too early', async () => {
    open();
    server.save.mockRejectedValue(new TypeError('offline'));
    north(77);
    await wait();
    autosave?.stop();
    server.save.mockReset();
    server.save.mockImplementation(async (_id, { document }) =>
      server.put({ document }),
    );
    open();
    expect(useEditor.getState().doc.north).toBe(77);
    await wait();
    expect(server.current().document.north).toBe(77);
  });

  it('takes the version of another device when it comes back', async () => {
    const saver = open();
    server.put({ document: { ...server.current().document, north: 90 } });
    await saver.refresh();
    expect(useEditor.getState().doc.north).toBe(90);
    await wait();
    expect(server.save).not.toHaveBeenCalled();
  });
});

describe('history', () => {
  it('counts a gesture as one step, and forgets a cancelled one', () => {
    openPlan('test', 'Chez moi', starterPlan());
    const { doc } = useEditor.getState();
    for (const value of [10, 20, 30]) editLive({ ...doc, north: value });
    endLive();
    expect(useEditor.getState().past).toHaveLength(1);
    editLive({ ...doc, north: 50 });
    cancelLive();
    expect(useEditor.getState().doc.north).toBe(30);
    undo();
    expect(useEditor.getState().doc).toBe(doc);
  });
});
