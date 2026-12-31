import { traitsOf } from './catalog';
import { toPlan } from './geometry';
import type { Item, Point } from './types';

/** A place around a piece of furniture: x, y and rotation relative to it. */
type Slot = readonly [x: number, y: number, rotation: number];

const chairSlots = (table: Item, chair: Item): Array<Slot> => {
  const { width: w, depth: d } = table;
  const out = chair.depth / 2 - 15;
  if (traitsOf(table).round) {
    const count = Math.max(3, Math.round((Math.PI * w) / 62));
    return Array.from({ length: count }, (_, k) => {
      const angle = -Math.PI / 2 + (k * 2 * Math.PI) / count;
      const radius = w / 2 + out;
      return [
        Math.cos(angle) * radius,
        Math.sin(angle) * radius,
        (angle * 180) / Math.PI + 90,
      ] as const;
    });
  }
  const count = Math.max(1, Math.floor(w / 60));
  const slots: Array<Slot> = [];
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / count;
    slots.push([x, -d / 2 - out, 0], [x, d / 2 + out, 180]);
  }
  if (d >= 70) slots.push([-w / 2 - out, 0, -90], [w / 2 + out, 0, 90]);
  return slots;
};

/** Where `child` goes around `parent`: chairs around a table... */
export const slotsAround = (child: Item, parent: Item): Array<Slot> => {
  const { width: w, depth: d } = parent;
  switch (child.type) {
    case 'chair':
      return chairSlots(parent, child);
    case 'night': {
      const x = w / 2 + child.width / 2 + 4;
      const y = -d / 2 + child.depth / 2 + 4;
      return [
        [-x, y, 0],
        [x, y, 0],
      ];
    }
    case 'coffee':
      return [[0, d / 2 + 42 + child.depth / 2, 0]];
    case 'dchair':
      return [[0, d / 2 + child.depth / 2 - 18, 180]];
    case 'rug': {
      const { role } = traitsOf(parent);
      if (role === 'sofa') return [[0, d / 2 + child.depth / 2 - 30, 0]];
      return [[0, role === 'bed' ? 30 : 0, 0]];
    }
    default:
      return [];
  }
};

export const placeInSlot = (
  child: Item,
  parent: Item,
  index: number,
): Pick<Item, 'x' | 'y' | 'rotation'> | null => {
  const slot = slotsAround(child, parent)[index];
  if (!slot) return null;
  const { x, y } = toPlan(parent, slot[0], slot[1]);
  return { x, y, rotation: (((parent.rotation + slot[2]) % 360) + 360) % 360 };
};

export interface Parent {
  readonly id: string;
  readonly slot: number;
}

/** The table of each chair, the bed of each night stand... by item id. */
export const parentsOf = (items: ReadonlyArray<Item>): Map<string, Parent> => {
  const parents = new Map<string, Parent>();
  const used = new Map<string, number>();
  for (const child of items) {
    let best: Item | undefined;
    let bestDistance = Infinity;
    for (const role of traitsOf(child).parent ?? []) {
      for (const parent of items) {
        if (parent === child || traitsOf(parent).role !== role) continue;
        const taken = used.get(parent.id + child.type) ?? 0;
        if (taken >= slotsAround(child, parent).length) continue;
        const distance = Math.hypot(parent.x - child.x, parent.y - child.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = parent;
        }
      }
      if (best) break;
    }
    if (best && bestDistance < 450) {
      const key = best.id + child.type;
      const slot = used.get(key) ?? 0;
      used.set(key, slot + 1);
      parents.set(child.id, { id: best.id, slot });
    }
  }
  return parents;
};

/** A rectangle around an item, in its own axes. */
export interface Zone {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const zone = (x0: number, y0: number, x1: number, y1: number): Zone => ({
  x0,
  y0,
  x1,
  y1,
});

/** The floor to keep clear around an item so that it can be used. */
export const clearZones = (item: Item): Array<Zone> => {
  const { around, role, front } = traitsOf(item);
  const w = item.width / 2;
  const d = item.depth / 2;
  if (around) {
    return [
      zone(-w, -d - around, w, -d),
      zone(-w, d, w, d + around),
      zone(-w - around, -d, -w, d),
      zone(w, -d, w + around, d),
    ];
  }
  if (role === 'bed') {
    const foot = zone(-w, d, w, d + 60);
    return item.width >= 120
      ? [zone(-w - 60, -d + 45, -w, d), zone(w, -d + 45, w + 60, d), foot]
      : [foot];
  }
  return front ? [zone(-w, d, w, d + front)] : [];
};

/** Where one stands to use an item, on the plan. */
export const accessPoints = (item: Item): Array<Point> => {
  const w = item.width / 2;
  const d = item.depth / 2;
  const places = (): Array<readonly [number, number]> => {
    switch (traitsOf(item).access) {
      case 'bed':
        return [
          [-w - 35, 0],
          [w + 35, 0],
        ];
      case 'table':
        return [
          [0, -d - 70],
          [0, d + 70],
          [-w - 70, 0],
          [w + 70, 0],
        ];
      case 'sofa':
        return [
          [-w + 25, d + 35],
          [w - 25, d + 35],
          [0, d + 30],
        ];
      case 'desk':
        return [
          [0, d + 75],
          [-w - 20, d + 40],
          [w + 20, d + 40],
        ];
      case 'front':
        return [[0, d + 35]];
      default:
        return [];
    }
  };
  return places().map(([x, y]) => toPlan(item, x, y));
};
