import { create } from 'zustand';

import { placeItems } from '../model/edit';
import type { Optimization } from '../model/optimize';
import { itemById, roomById } from '../model/types';
import type { OpeningKind, PlanDocument, Selection } from '../model/types';

export type Tool = 'select' | 'room' | 'outline' | OpeningKind;
export type View = 'plan' | '3d' | 'both';
export type Overlay = 'measures' | 'clearance' | 'paths' | 'light' | 'bagua';
export type Panel = 'items' | 'rooms' | 'settings' | 'selection' | 'analysis';

/** Centre of the plan on screen, and centimetres per pixel. */
export interface Viewport {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export interface EditorState {
  /** The plan on screen, null before one is open. */
  readonly planId: string | null;
  readonly name: string;
  readonly doc: PlanDocument;
  /** The document a gesture started from, while it lasts. */
  readonly base: PlanDocument | null;
  readonly past: ReadonlyArray<PlanDocument>;
  readonly future: ReadonlyArray<PlanDocument>;
  readonly selection: Selection | null;
  readonly tool: Tool;
  readonly view: View;
  readonly overlays: Readonly<Record<Overlay, boolean>>;
  /** Walls that two rooms share move together. */
  readonly linked: boolean;
  /** Tabs of the left and right panels, and of the single one on phones. */
  readonly left: 'items' | 'rooms' | 'settings';
  readonly right: 'selection' | 'analysis';
  readonly panel: Panel;
  readonly layouts: Optimization | null;
  /** The proposal shown on the plan, not kept yet. */
  readonly preview: number | null;
  readonly viewport: Viewport | null;
}

const HISTORY = 120;
const EMPTY: PlanDocument = {
  version: 2,
  north: 0,
  ceiling: 250,
  rooms: [],
  items: [],
};

const initial = (
  planId: string | null,
  name: string,
  doc: PlanDocument,
): EditorState => ({
  planId,
  name,
  doc,
  base: null,
  past: [],
  future: [],
  selection: null,
  tool: 'select',
  view: 'plan',
  overlays: {
    measures: true,
    clearance: false,
    paths: false,
    light: false,
    bagua: false,
  },
  linked: true,
  left: 'items',
  right: 'analysis',
  panel: 'items',
  layouts: null,
  preview: null,
  viewport: null,
});

export const useEditor = create<EditorState>(() => initial(null, '', EMPTY));

const { getState: get, setState: set } = useEditor;

/** The selection, unless what it names is gone. */
const stillThere = (
  doc: PlanDocument,
  selection: Selection | null,
): Selection | null => {
  if (!selection) return null;
  switch (selection.kind) {
    case 'item':
      return itemById(doc, selection.id) ? selection : null;
    case 'room':
      return roomById(doc, selection.id) ? selection : null;
    case 'opening': {
      const room = roomById(doc, selection.roomId);
      return room?.openings.some(({ id }) => id === selection.id)
        ? selection
        : null;
    }
    default: {
      const room = roomById(doc, selection.roomId);
      if (!room) return null;
      return selection.index < room.points.length
        ? selection
        : { kind: 'room', id: room.id };
    }
  }
};

const commit = (from: PlanDocument, doc: PlanDocument) => {
  if (doc === from) {
    set({ doc, base: null });
    return;
  }
  set(({ past, selection }) => ({
    doc,
    base: null,
    past: [...past.slice(1 - HISTORY), from],
    future: [],
    selection: stillThere(doc, selection),
    layouts: null,
    preview: null,
  }));
};

export const openPlan = (planId: string, name: string, doc: PlanDocument) => {
  const { view, overlays, linked } = get();
  set({ ...initial(planId, name, doc), view, overlays, linked }, true);
};

/** Forgets the plan once its page is left. */
export const closePlan = () => set({ planId: null });

/** Replaces the document with a newer one, keeping the place on screen. */
export const replacePlan = (name: string, doc: PlanDocument) =>
  set(({ selection }) => ({
    name,
    doc,
    base: null,
    past: [],
    future: [],
    selection: stillThere(doc, selection),
    layouts: null,
    preview: null,
  }));

export const rename = (name: string) => set({ name });

/** One change, one step back. */
export const edit = (change: (doc: PlanDocument) => PlanDocument) => {
  const { base, doc } = get();
  const from = base ?? doc;
  commit(from, change(from));
};

/** Shows a change while a gesture lasts. */
export const editLive = (doc: PlanDocument) =>
  set((state) => ({
    doc,
    base: state.base ?? state.doc,
    preview: null,
    layouts: null,
  }));

export const endLive = (
  finish: (doc: PlanDocument) => PlanDocument = (doc) => doc,
) => {
  const { base, doc } = get();
  if (base) commit(base, finish(doc));
};

export const cancelLive = () =>
  set(({ base, doc }) => ({ doc: base ?? doc, base: null }));

export const undo = () =>
  set(({ past, future, doc, selection }) => {
    const before = past.at(-1);
    if (!before) return {};
    return {
      doc: before,
      base: null,
      past: past.slice(0, -1),
      future: [doc, ...future],
      selection: stillThere(before, selection),
      layouts: null,
      preview: null,
    };
  });

export const redo = () =>
  set(({ past, future, doc, selection }) => {
    const [after, ...rest] = future;
    if (!after) return {};
    return {
      doc: after,
      base: null,
      past: [...past, doc],
      future: rest,
      selection: stillThere(after, selection),
      layouts: null,
      preview: null,
    };
  });

/** Selects, and shows the settings of the selection unless `quiet`. */
export const select = (selection: Selection | null, quiet = false) =>
  set(
    selection && !quiet
      ? { selection, right: 'selection', panel: 'selection' }
      : { selection },
  );

export const setTool = (tool: Tool) => set({ tool });
/** The plan gets another size on screen: it is fitted again. */
export const setView = (view: View) => set({ view, viewport: null });
export const setLinked = (linked: boolean) => set({ linked });
export const setViewport = (viewport: Viewport | null) => set({ viewport });
export const toggleOverlay = (overlay: Overlay, shown: boolean) =>
  set(({ overlays }) => ({ overlays: { ...overlays, [overlay]: shown } }));

export const showPanel = (panel: Panel) =>
  set(
    panel === 'selection' || panel === 'analysis'
      ? { panel, right: panel }
      : { panel, left: panel },
  );

export const showLayouts = (layouts: Optimization | null) =>
  set({ layouts, preview: null });
export const previewLayout = (preview: number | null) => set({ preview });
export const keepLayout = () => {
  const { layouts, preview } = get();
  const places =
    preview === null ? undefined : layouts?.proposals[preview]?.places;
  if (places) edit((doc) => placeItems(doc, places));
};

let shown: {
  readonly doc: PlanDocument;
  readonly layouts: Optimization;
  readonly index: number;
  readonly result: PlanDocument;
} | null = null;

/** The document on screen: with the proposal being tried, if any. */
export const shownDoc = ({
  doc,
  layouts,
  preview,
}: EditorState): PlanDocument => {
  const places =
    preview === null ? undefined : layouts?.proposals[preview]?.places;
  if (!layouts || preview === null || !places) return doc;
  if (
    shown?.doc !== doc ||
    shown.layouts !== layouts ||
    shown.index !== preview
  ) {
    shown = { doc, layouts, index: preview, result: placeItems(doc, places) };
  }
  return shown.result;
};
