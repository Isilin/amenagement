import { create } from 'zustand';

import type { PlanDocument } from '../model/types';
import { replacePlan, useEditor } from './editor';

import { isStatus } from '@/api/fetcher';
import type { Plan, PlanChange } from '@/api/generated/model';

export type SaveStatus =
  | 'saved'
  /** Changes wait for a pause. */
  | 'waiting'
  | 'saving'
  /** Not saved: the server could not be reached. */
  | 'failed'
  | 'signed-out'
  /** The plan was changed elsewhere. */
  | 'conflict'
  | 'deleted';

export const useSaveStatus = create<{ readonly status: SaveStatus }>(() => ({
  status: 'saved',
}));

export interface PlanApi {
  readonly load: (id: string) => Promise<Plan>;
  readonly save: (id: string, change: PlanChange) => Promise<Plan>;
}

/** Unsaved changes, kept in the browser until the server has them. */
interface Backup {
  readonly revision: number;
  readonly name: string;
  readonly document: PlanDocument;
}

const PAUSE = 800;
const RETRY = 10_000;
const backupKey = (id: string) => `amenagement:unsaved:${id}`;

const readBackup = (id: string): Backup | null => {
  try {
    return JSON.parse(
      localStorage.getItem(backupKey(id)) ?? 'null',
    ) as Backup | null;
  } catch {
    return null;
  }
};

const writeBackup = (id: string, backup: Backup | null) => {
  try {
    if (backup) localStorage.setItem(backupKey(id), JSON.stringify(backup));
    else localStorage.removeItem(backupKey(id));
  } catch {
    // Storage full or refused: the server still gets the changes.
  }
};

/** Same content, whatever the order of the keys. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(
          Object.entries(inner).toSorted(([a], [b]) => (a < b ? -1 : 1)),
        )
      : inner,
  );

type Content = Pick<Plan, 'name' | 'document'>;

const same = (a: Content, b: Content) =>
  a.name === b.name && canonical(a.document) === canonical(b.document);

/**
 * Saves the plan of the editor as it changes. Each save names the revision it
 * comes from: the server refuses it when another device saved in between.
 */
export const startAutosave = (plan: Plan, api: PlanApi) => {
  const { id } = plan;
  let revision = plan.revision;
  let saved: Content = plan;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;

  const status = () => useSaveStatus.getState().status;
  const setStatus = (next: SaveStatus) => {
    if (!stopped) useSaveStatus.setState({ status: next });
  };
  const content = (): Content => {
    const { name, doc, base } = useEditor.getState();
    return { name, document: base ?? doc };
  };
  const isDirty = () => {
    const now = content();
    return now.name !== saved.name || now.document !== saved.document;
  };
  const adopt = (latest: Plan, now: Content) => {
    revision = latest.revision;
    saved = now;
  };

  const save = async (): Promise<void> => {
    clearTimeout(timer);
    if (running) return;
    const now = content();
    if (!isDirty()) return;
    running = true;
    setStatus('saving');
    try {
      adopt(
        await api.save(id, {
          revision,
          ...(now.name !== saved.name && { name: now.name }),
          ...(now.document !== saved.document && { document: now.document }),
        }),
        now,
      );
      if (isDirty()) schedule(0);
      else {
        writeBackup(id, null);
        setStatus('saved');
      }
    } catch (error) {
      if (isStatus(error, 409)) await resolveConflict(now);
      else if (isStatus(error, 401)) setStatus('signed-out');
      else if (isStatus(error, 404)) setStatus('deleted');
      else {
        setStatus('failed');
        schedule(RETRY);
      }
    } finally {
      running = false;
    }
  };

  function schedule(delay: number) {
    clearTimeout(timer);
    if (!stopped) timer = setTimeout(() => void save(), delay);
  }

  /** The save may have gone through, with only its answer lost. */
  const resolveConflict = async (sent: Content) => {
    try {
      const latest = await api.load(id);
      if (same(latest, sent)) {
        adopt(latest, sent);
        setStatus('saved');
        if (isDirty()) schedule(0);
        else writeBackup(id, null);
        return;
      }
    } catch {
      // Decided below: nothing is overwritten.
    }
    setStatus('conflict');
  };

  const unsubscribe = useEditor.subscribe((state, before) => {
    const unchanged =
      state.name === before.name &&
      state.doc === before.doc &&
      state.base === before.base;
    if (unchanged) return;
    // A gesture in progress is not a change yet.
    if (state.base || !isDirty()) return;
    writeBackup(id, { revision, ...content() });
    if (status() === 'conflict' || status() === 'deleted') return;
    setStatus('waiting');
    schedule(PAUSE);
  });

  useSaveStatus.setState({ status: 'saved' });
  const backup = readBackup(id);
  if (backup && !same(backup, plan)) {
    replacePlan(backup.name, backup.document);
    if (backup.revision === revision) schedule(0);
    else setStatus('conflict');
  } else {
    writeBackup(id, null);
  }

  return {
    save,
    hasUnsaved: () => status() !== 'saved' || isDirty(),

    /** Takes the version of another device, if nothing is waiting here. */
    refresh: async () => {
      if (running || status() !== 'saved' || isDirty()) return;
      const latest = await api.load(id);
      if (latest.revision === revision || isDirty()) return;
      adopt(latest, latest);
      replacePlan(latest.name, latest.document);
    },

    /** Ends a conflict with the version of the server, or with this one. */
    settle: async (keep: 'server' | 'mine') => {
      const latest = await api.load(id);
      if (keep === 'server') {
        adopt(latest, latest);
        replacePlan(latest.name, latest.document);
        writeBackup(id, null);
        setStatus('saved');
      } else {
        adopt(latest, latest);
        setStatus('waiting');
        await save();
      }
    },

    /** Saves what is left, then lets go. */
    stop: () => {
      clearTimeout(timer);
      unsubscribe();
      if (isDirty() && status() !== 'conflict' && status() !== 'deleted') {
        void save();
      }
      stopped = true;
    },
  };
};

export type Autosave = ReturnType<typeof startAutosave>;
