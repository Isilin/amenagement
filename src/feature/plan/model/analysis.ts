import { OPENING_KINDS, ROOM_TYPES, traitsOf } from './catalog';
import {
  bearing,
  directionIndex,
  directionName,
  metres,
  percent,
} from './format';
import {
  angleBetween,
  dot,
  gapBehind,
  isOnItem,
  itemCorners,
  itemDirection,
  itemsIn,
  minus,
  shapeOf,
  toItem,
  toPlan,
  boxOf,
  type Shape,
} from './geometry';
import { lightMap, type LightMap } from './light';
import { accessPoints, clearZones, parentsOf, type Parent } from './relations';
import type { Item, PlanDocument, Point, Room } from './types';
import { sillOf, structureOf, topOf, type RoomOpening } from './walls';

export const CATEGORIES = {
  flow: 'Circulation',
  clearance: 'Dégagements',
  light: 'Lumière',
  balance: 'Répartition',
  fengshui: 'Feng shui',
  comfort: 'Confort',
} as const;

export type Category = keyof typeof CATEGORIES;
export type Severity = 'error' | 'warning' | 'tip' | 'good' | 'info';

const WEIGHTS: Readonly<Record<Category, number>> = {
  flow: 1.5,
  clearance: 1.5,
  light: 1,
  balance: 0.7,
  fengshui: 0.7,
  comfort: 1,
};
const PENALTIES: Readonly<Record<Severity, number>> = {
  error: 22,
  warning: 9,
  tip: 3,
  good: 0,
  info: 0,
};
const DAYLIGHT = [
  'lumière douce et constante, idéale pour travailler ou peindre',
  'lumière du matin, douce',
  'soleil du matin, agréable dans une chambre ou une cuisine',
  'beau soleil du matin jusqu’au début d’après-midi',
  'soleil une grande partie de la journée, chaleur l’été',
  'soleil de l’après-midi, très lumineux et chaud l’été',
  'soleil de fin de journée, chaud l’été',
  'lumière de fin de journée, plutôt douce',
];
const LIVING: ReadonlySet<string> = new Set(['sejour', 'chambre', 'bureau']);
/** Rooms where a passage of 50 cm is enough. */
const TIGHT: ReadonlySet<string> = new Set([
  'sdb',
  'wc',
  'dressing',
  'couloir',
]);

export interface Mark extends Point {
  readonly label: string;
}

export interface Issue {
  readonly severity: Severity;
  readonly category: Category;
  readonly message: string;
  readonly itemIds: ReadonlyArray<string>;
}

export interface Path {
  readonly points: ReadonlyArray<Point>;
  readonly narrow: boolean;
}

export interface RoomReport {
  /** Out of 100, null in an empty room. */
  readonly score: number | null;
  readonly scores: Readonly<Record<Category, number>>;
  /** Weighted sum of the penalties: what the optimiser brings down. */
  readonly cost: number;
  readonly issues: ReadonlyArray<Issue>;
  readonly flagged: ReadonlyMap<string, 'error' | 'warning'>;
  /** Clear zones that are not clear: `<item id>:<index>`. */
  readonly blockedZones: ReadonlySet<string>;
  readonly marks: ReadonlyArray<Mark>;
  readonly paths: ReadonlyArray<Path>;
  readonly unreachable: ReadonlyArray<Point>;
  readonly light: LightMap | null;
}

/* ---- the floor as a grid ---- */

const CELL = 10;
const PAD = 3;
const WALL = 1;
const FURNITURE = 2;

interface Grid {
  readonly columns: number;
  readonly rows: number;
  readonly x: number;
  readonly y: number;
  /** WALL out of the room, 0 on the floor and through the doors. */
  readonly base: Uint8Array;
  /** Cells on a doorstep, where a narrow passage is normal. */
  readonly doorstep: Uint8Array;
}

/** What does not depend on the furniture: computed once per room. */
export interface RoomContext {
  readonly room: Room;
  readonly shape: Shape;
  readonly north: number;
  readonly grid: Grid;
  readonly openings: ReadonlyArray<RoomOpening>;
  readonly doors: ReadonlyArray<RoomOpening & { cells: ReadonlyArray<number> }>;
  readonly windows: ReadonlyArray<RoomOpening>;
  /** The door people come in by. */
  readonly main: RoomOpening | null;
}

type Range = readonly [i0: number, j0: number, i1: number, j1: number];

const rangeOf = (grid: Grid, points: ReadonlyArray<Point>): Range => {
  const { x0, y0, x1, y1 } = boxOf(points);
  return [
    Math.max(0, Math.floor((x0 - grid.x) / CELL)),
    Math.max(0, Math.floor((y0 - grid.y) / CELL)),
    Math.min(grid.columns - 1, Math.floor((x1 - grid.x) / CELL)),
    Math.min(grid.rows - 1, Math.floor((y1 - grid.y) / CELL)),
  ];
};

const eachCell = (
  grid: Grid,
  [i0, j0, i1, j1]: Range,
  visit: (cell: number, x: number, y: number) => void,
) => {
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      visit(
        j * grid.columns + i,
        grid.x + (i + 0.5) * CELL,
        grid.y + (j + 0.5) * CELL,
      );
    }
  }
};

/** Corners of the floor between two depths in front of an opening. */
const bandOf = (
  { p0, p1, n }: RoomOpening,
  near: number,
  far: number,
): Array<Point> =>
  [p0, p1].flatMap((p) =>
    [near, far].map((d) => ({ x: p.x + n.x * d, y: p.y + n.y * d })),
  );

const along = ({ p0, u }: RoomOpening, x: number, y: number) =>
  (x - p0.x) * u.x + (y - p0.y) * u.y;
const inward = ({ p0, n }: RoomOpening, x: number, y: number) =>
  (x - p0.x) * n.x + (y - p0.y) * n.y;

const otherSide = ({ rooms }: RoomOpening, room: Room): Room | undefined =>
  rooms.find((other) => other.id !== room.id);

const beyond = (opening: RoomOpening, room: Room): string => {
  const other = otherSide(opening, room);
  return other ? other.name || ROOM_TYPES[other.type] : 'l’extérieur';
};

const mainDoor = (
  room: Room,
  doors: ReadonlyArray<RoomOpening>,
): RoomOpening | null => {
  const rank = (door: RoomOpening) => {
    const other = otherSide(door, room);
    if (!other) return door.opening.kind === 'door' ? 3 : 0;
    if (other.type === 'entree' || other.type === 'couloir') return 4;
    return other.type === 'sejour' ? 2 : 1;
  };
  return doors.toSorted((a, b) => rank(b) - rank(a))[0] ?? null;
};

export const roomContext = (doc: PlanDocument, room: Room): RoomContext => {
  const shape = shapeOf(room);
  const { x0, y0, x1, y1 } = shape.box;
  const columns = Math.ceil((x1 - x0) / CELL) + 2 * PAD;
  const rows = Math.ceil((y1 - y0) / CELL) + 2 * PAD;
  const grid: Grid = {
    columns,
    rows,
    x: x0 - PAD * CELL,
    y: y0 - PAD * CELL,
    base: new Uint8Array(columns * rows),
    doorstep: new Uint8Array(columns * rows),
  };
  eachCell(grid, [0, 0, columns - 1, rows - 1], (cell, x, y) => {
    if (!shape.contains(x, y)) grid.base[cell] = WALL;
  });

  const openings = structureOf(doc).byRoom.get(room.id) ?? [];
  const doors = openings
    .filter(
      ({ opening: { kind } }) =>
        kind === 'door' ||
        kind === 'passage' ||
        (kind === 'french' && room.type === 'loggia'),
    )
    .map((door) => {
      const cells: Array<number> = [];
      const band = rangeOf(grid, bandOf(door, -PAD * CELL - 5, 45));
      eachCell(grid, band, (cell, x, y) => {
        const s = along(door, x, y);
        if (s < 0 || s > door.length) return;
        const depth = inward(door, x, y);
        if (depth < 0) grid.base[cell] = 0;
        if (depth <= 40) {
          grid.doorstep[cell] = 1;
          if (depth > 0 && depth <= 15) cells.push(cell);
        }
      });
      return { ...door, cells };
    });

  return {
    room,
    shape,
    north: doc.north,
    grid,
    openings,
    doors,
    windows: openings.filter(
      ({ opening: { kind } }) => kind === 'window' || kind === 'french',
    ),
    main: mainDoor(room, doors),
  };
};

/** Distance of each cell to the nearest obstacle, in cm. */
const distances = (blocked: Uint8Array, columns: number, rows: number) => {
  const d = new Float32Array(columns * rows);
  for (let c = 0; c < d.length; c++) d[c] = blocked[c] ? 0 : 1e6;
  const relax = (i: number, j: number, step: 1 | -1) => {
    const c = j * columns + i;
    let v = d[c]!;
    if (!v) return;
    const has = (di: number, dj: number) =>
      i + di >= 0 && i + di < columns && j + dj >= 0 && j + dj < rows;
    if (has(-step, 0)) v = Math.min(v, d[c - step]! + 10);
    if (has(0, -step)) {
      const above = c - step * columns;
      v = Math.min(v, d[above]! + 10);
      if (has(-1, 0)) v = Math.min(v, d[above - 1]! + 14);
      if (has(1, 0)) v = Math.min(v, d[above + 1]! + 14);
    }
    d[c] = v;
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) relax(i, j, 1);
  }
  for (let j = rows - 1; j >= 0; j--) {
    for (let i = columns - 1; i >= 0; i--) relax(i, j, -1);
  }
  return d;
};

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/* ---- the report of a room ---- */

export interface EvaluateOptions {
  /** Only the cost: no messages, paths or light map. */
  readonly costOnly?: boolean;
  readonly parents?: ReadonlyMap<string, Parent>;
}

export const evaluateRoom = (
  context: RoomContext,
  items: ReadonlyArray<Item>,
  { costOnly = false, parents = parentsOf(items) }: EvaluateOptions = {},
): RoomReport => {
  const { room, shape, grid, openings, doors, windows, main, north } = context;
  const { columns, rows, doorstep } = grid;
  const { box, area } = shape;

  const penalties: Record<Category, number> = {
    flow: 0,
    clearance: 0,
    light: 0,
    balance: 0,
    fengshui: 0,
    comfort: 0,
  };
  const issues: Array<Issue> = [];
  const flagged = new Map<string, 'error' | 'warning'>();
  const blockedZones = new Set<string>();
  const marks: Array<Mark> = [];
  const paths: Array<Path> = [];
  const unreachable: Array<Point> = [];

  const add = (
    severity: Severity,
    category: Category,
    message: string,
    itemIds: ReadonlyArray<string> = [],
    extra = 0,
    mark?: Mark,
  ) => {
    const counts = severity !== 'good' && severity !== 'info';
    penalties[category] += PENALTIES[severity] + (counts ? extra : 0);
    if (costOnly) return;
    issues.push({ severity, category, message, itemIds });
    if (severity === 'error' || severity === 'warning') {
      for (const id of itemIds) {
        if (flagged.get(id) !== 'error') flagged.set(id, severity);
      }
    }
    if (mark) marks.push(mark);
  };

  const parentId = (item: Item) => parents.get(item.id)?.id;
  /** Items that go together may touch: a chair and its table. */
  const related = (a: Item, b: Item) =>
    a.on === b.id ||
    b.on === a.id ||
    parentId(a) === b.id ||
    parentId(b) === a.id ||
    (parentId(a) !== undefined && parentId(a) === parentId(b));

  // Furniture on the grid.
  const blocked = grid.base.slice();
  const owner = new Int16Array(blocked.length).fill(-1);
  const overlaps = new Map<string, number>();
  items.forEach((item, k) => {
    if (traitsOf(item).flat) return;
    let inside = 0;
    eachCell(grid, rangeOf(grid, itemCorners(item)), (cell, x, y) => {
      if (blocked[cell] === WALL || !isOnItem(item, x, y)) return;
      inside++;
      const other = owner[cell]!;
      if (other >= 0 && !related(item, items[other]!)) {
        const key = `${Math.min(other, k)},${Math.max(other, k)}`;
        overlaps.set(key, (overlaps.get(key) ?? 0) + 1);
      }
      owner[cell] = k;
      blocked[cell] = FURNITURE;
    });
    const expected = (item.width * item.depth) / (CELL * CELL);
    const out = expected - inside;
    const tolerance =
      Math.max(6, expected * 0.12) + ((item.width + item.depth) / CELL) * 0.5;
    if (out > tolerance) {
      add(
        'error',
        'clearance',
        `${item.name} dépasse des murs de la pièce`,
        [item.id],
        out * 0.5,
      );
    }
  });
  for (const [key, count] of overlaps) {
    if (count < 2) continue;
    const [a, b] = key.split(',').map((k) => items[Number(k)]!) as [Item, Item];
    add(
      'error',
      'clearance',
      `${a.name} et ${b.name} se chevauchent`,
      [a.id, b.id],
      count * 0.8,
    );
  }

  // Clear floor around the furniture.
  items.forEach((item, k) => {
    if (parents.has(item.id)) return;
    const { around, role, front } = traitsOf(item);
    const zones = clearZones(item);
    let worst = 0;
    zones.forEach((zone, index) => {
      const corners = [
        toPlan(item, zone.x0, zone.y0),
        toPlan(item, zone.x1, zone.y0),
        toPlan(item, zone.x1, zone.y1),
        toPlan(item, zone.x0, zone.y1),
      ];
      let total = 0;
      let busy = 0;
      eachCell(grid, rangeOf(grid, corners), (cell, x, y) => {
        const p = toItem(item, x, y);
        if (p.x < zone.x0 || p.x > zone.x1 || p.y < zone.y0 || p.y > zone.y1) {
          return;
        }
        total++;
        const other = owner[cell]!;
        if (
          blocked[cell] === WALL ||
          (blocked[cell] === FURNITURE &&
            other !== k &&
            !related(item, items[other]!))
        ) {
          busy++;
        }
      });
      const expected =
        ((zone.x1 - zone.x0) * (zone.y1 - zone.y0)) / (CELL * CELL);
      if (expected > total) {
        busy += expected - total;
        total = expected;
      }
      const ratio = busy / Math.max(1, total);
      if (ratio <= 0.12) return;
      blockedZones.add(`${item.id}:${index}`);
      const severity = ratio > 0.4 ? 'warning' : 'tip';
      if (around) {
        worst = Math.max(worst, ratio);
      } else if (role === 'bed') {
        const side =
          zones.length === 3
            ? (['côté gauche', 'côté droit', 'au pied'] as const)[index]
            : 'au pied';
        add(
          severity,
          'clearance',
          `Il manque de la place ${side} de ${item.name} (60 cm conseillés)`,
          [item.id],
          ratio * 15,
        );
      } else {
        add(
          severity,
          'clearance',
          `Dégagement trop court devant ${item.name} (${front} cm conseillés)`,
          [item.id],
          ratio * 15,
        );
      }
    });
    if (worst > 0.12) {
      add(
        worst > 0.35 ? 'warning' : 'tip',
        'clearance',
        `Pas assez de recul autour de ${item.name} pour tirer les chaises (75 cm conseillés)`,
        [item.id],
        worst * 15,
      );
    }
  });

  // Doors that hit something.
  for (const door of openings) {
    const { opening, ownerN, n, p0, p1, u, length } = door;
    if (opening.kind !== 'door') continue;
    const swing = opening.inward ? 1 : -1;
    if (swing * dot(ownerN, n) <= 0) continue;
    const atEnd = opening.hinge === 'end';
    const pivot = atEnd ? p1 : p0;
    const sense = atEnd ? -1 : 1;
    const hit = new Set<number>();
    const reach = [
      { x: pivot.x - length, y: pivot.y - length },
      { x: pivot.x + length, y: pivot.y + length },
    ];
    eachCell(grid, rangeOf(grid, reach), (cell, x, y) => {
      if (blocked[cell] !== FURNITURE) return;
      const d = { x: x - pivot.x, y: y - pivot.y };
      if (d.x * d.x + d.y * d.y > length * length) return;
      if (dot(d, n) <= 0 || dot(d, u) * sense < 0) return;
      hit.add(owner[cell]!);
    });
    for (const k of hit) {
      const item = items[k]!;
      add(
        'error',
        'flow',
        `La porte vers ${beyond(door, room)} heurte ${item.name}`,
        [item.id],
        4,
      );
    }
  }

  // Windows that are covered.
  for (const window of windows) {
    const { opening, length } = window;
    const french = opening.kind === 'french';
    const depth = french ? 70 : 45;
    const hit = new Set<number>();
    eachCell(
      grid,
      rangeOf(grid, bandOf(window, 0, depth + 5)),
      (cell, x, y) => {
        if (blocked[cell] !== FURNITURE) return;
        const s = along(window, x, y);
        const d = inward(window, x, y);
        if (s >= 5 && s <= length - 5 && d > 0 && d <= depth) {
          hit.add(owner[cell]!);
        }
      },
    );
    for (const k of hit) {
      const item = items[k]!;
      if (item.height <= (french ? 45 : sillOf(opening) + 10)) continue;
      add(
        'warning',
        french ? 'flow' : 'light',
        french
          ? `${item.name} bloque l’accès à la porte-fenêtre`
          : `${item.name} masque la fenêtre (plus haut que l’allège)`,
        [item.id],
        3,
      );
    }
  }

  // Getting around.
  if (!main) {
    if (items.length > 0) {
      add(
        'tip',
        'flow',
        'Aucune porte dans cette pièce : ajoutez-en une pour analyser les trajets',
      );
    }
  } else {
    const room50 = distances(blocked, columns, rows);
    const cellAt = (x: number, y: number) => {
      const i = Math.floor((x - grid.x) / CELL);
      const j = Math.floor((y - grid.y) / CELL);
      return i < 0 || j < 0 || i >= columns || j >= rows ? -1 : j * columns + i;
    };
    const start = doors.find((door) => door.opening === main.opening)!;
    /** From the main door, through passages `width` cm from any obstacle. */
    const explore = (width: number) => {
      const from = new Int32Array(blocked.length).fill(-1);
      const queue = new Int32Array(blocked.length);
      let head = 0;
      let tail = 0;
      for (const cell of start.cells) {
        if (from[cell] === -1 && !blocked[cell]) {
          from[cell] = cell;
          queue[tail++] = cell;
        }
      }
      while (head < tail) {
        const cell = queue[head++]!;
        const i = cell % columns;
        const j = (cell - i) / columns;
        for (const [di, dj] of NEIGHBOURS) {
          const ni = i + di;
          const nj = j + dj;
          if (ni < 0 || nj < 0 || ni >= columns || nj >= rows) continue;
          const next = nj * columns + ni;
          if (from[next] !== -1 || blocked[next]) continue;
          if (room50[next]! < width && !doorstep[next]) continue;
          from[next] = cell;
          queue[tail++] = next;
        }
      }
      return from;
    };
    const by50 = explore(25);
    const tight = TIGHT.has(room.type);
    const by80 = tight ? by50 : explore(40);

    /** The reached cell nearest to a point, within 40 cm. */
    const nearest = (from: Int32Array, { x, y }: Point): number => {
      const i0 = Math.floor((x - grid.x) / CELL);
      const j0 = Math.floor((y - grid.y) / CELL);
      for (let ring = 0; ring <= 4; ring++) {
        for (let j = j0 - ring; j <= j0 + ring; j++) {
          for (let i = i0 - ring; i <= i0 + ring; i++) {
            const distance = Math.max(Math.abs(i - i0), Math.abs(j - j0));
            if (distance !== ring) continue;
            if (i < 0 || j < 0 || i >= columns || j >= rows) continue;
            const cell = j * columns + i;
            if (from[cell] !== -1) return cell;
          }
        }
      }
      return -1;
    };

    const walkable = (x: number, y: number) => {
      const cell = cellAt(x, y);
      return (
        cell >= 0 &&
        !blocked[cell] &&
        (room50[cell]! >= 25 || doorstep[cell] === 1)
      );
    };
    const straight = (a: Point, b: Point) => {
      const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5);
      for (let k = 1; k < steps; k++) {
        const t = k / steps;
        if (!walkable(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) {
          return false;
        }
      }
      return true;
    };
    const trace = (target: number) => {
      const steps: Array<Point> = [];
      let narrowest = Infinity;
      for (let cell = target, guard = 0; guard < blocked.length; guard++) {
        const i = cell % columns;
        const j = (cell - i) / columns;
        steps.push({
          x: grid.x + (i + 0.5) * CELL,
          y: grid.y + (j + 0.5) * CELL,
        });
        if (!doorstep[cell]) narrowest = Math.min(narrowest, room50[cell]!);
        if (by50[cell] === cell) break;
        cell = by50[cell]!;
      }
      const points = [steps[0]!];
      for (let i = 0; i < steps.length - 1;) {
        let j = steps.length - 1;
        while (j > i + 1 && !straight(steps[i]!, steps[j]!)) j--;
        points.push(steps[j]!);
        i = j;
      }
      paths.push({ points, narrow: narrowest < 40 });
    };

    for (const item of items) {
      if (parents.has(item.id)) continue;
      const places = accessPoints(item);
      if (places.length === 0) continue;
      const { access } = traitsOf(item);
      const reached = places.map((place) => nearest(by50, place));
      const count = reached.filter((cell) => cell >= 0).length;
      const easy = tight
        ? count
        : places.filter((place) => nearest(by80, place) >= 0).length;
      const sides = access === 'bed' ? item.width >= 120 : access === 'table';
      if (count === 0) {
        add(
          'error',
          'flow',
          `${item.name} est inaccessible : aucun passage d’au moins 50 cm depuis la porte`,
          [item.id],
          6,
        );
      } else if (sides && count === 1) {
        add(
          'warning',
          'flow',
          access === 'bed'
            ? `${item.name} n’est accessible que d’un côté (prévoir 60 cm de chaque côté)`
            : `On n’accède à ${item.name} que d’un côté`,
          [item.id],
          2,
        );
      } else if (sides) {
        if (access === 'bed' && easy < 2) {
          add(
            'tip',
            'flow',
            `Passage étroit autour de ${item.name} (moins de 80 cm)`,
            [item.id],
          );
        }
      } else if (easy === 0) {
        add(
          'warning',
          'flow',
          `Passage étroit pour atteindre ${item.name} (moins de 80 cm)`,
          [item.id],
          2,
        );
      }
      if (!costOnly) {
        const target = reached.find((cell) => cell >= 0);
        if (target === undefined) unreachable.push(places[0]!);
        else trace(target);
      }
    }

    for (const door of doors) {
      if (door === start) continue;
      const target = door.cells.find((cell) => by50[cell] !== -1);
      const name = beyond(door, room);
      if (target === undefined) {
        add('error', 'flow', `Le passage vers ${name} est bloqué`, [], 6);
      } else {
        if (!tight && !door.cells.some((cell) => by80[cell] !== -1)) {
          add(
            'warning',
            'flow',
            `Passage étroit vers ${name} (moins de 80 cm)`,
            [],
            2,
          );
        }
        if (!costOnly) trace(target);
      }
    }
  }

  const living = LIVING.has(room.type);
  const solid = items.filter((item) => !traitsOf(item).flat);
  const width = box.x1 - box.x0;
  const height = box.y1 - box.y0;

  // Balance.
  if ((living || room.type === 'entree') && solid.length > 0) {
    const used =
      solid.reduce((sum, item) => sum + item.width * item.depth, 0) / area;
    if (used > 0.5) {
      add(
        used > 0.6 ? 'warning' : 'tip',
        'balance',
        `Pièce chargée : ${percent(used)} du sol est occupé (au-delà de 50 %, l’espace paraît encombré)`,
        [],
        (used - 0.5) * 60,
      );
    } else if (used < 0.12 && room.type !== 'entree') {
      add(
        'tip',
        'balance',
        `Pièce peu meublée : ${percent(used)} du sol occupé`,
      );
    } else {
      add('good', 'balance', `Occupation du sol équilibrée : ${percent(used)}`);
    }
  }
  if (solid.length >= 3 && living) {
    let mass = 0;
    let mx = 0;
    let my = 0;
    for (const item of solid) {
      const m = item.width * item.depth * Math.max(item.height, 30);
      mass += m;
      mx += m * item.x;
      my += m * item.y;
    }
    const { x: cx, y: cy } = shape.center;
    const dx = (mx / mass - cx) / (width / 2);
    const dy = (my / mass - cy) / (height / 2);
    const lean = Math.hypot(dx, dy);
    if (lean > 0.4) {
      add(
        'tip',
        'balance',
        `Poids visuel concentré côté ${directionName(bearing(dx, dy, north))} : équilibrez avec un meuble ou une plante en face`,
        [],
        (lean - 0.4) * 20,
        {
          x: cx - (dx * width) / 4,
          y: cy - (dy * height) / 4,
          label: 'équilibrer ici',
        },
      );
    } else {
      add('good', 'balance', 'Masses bien réparties dans la pièce');
    }
  }

  // Comfort.
  const withRole = (role: string) =>
    items.find((item) => traitsOf(item).role === role);
  for (const item of items) {
    const { wall, corner, role } = traitsOf(item);
    if (parents.has(item.id)) continue;
    if (corner) {
      const side = itemDirection(item, -1, 0);
      const px = item.x + side.x * (item.width / 2 + 6);
      const py = item.y + side.y * (item.width / 2 + 6);
      const turned = {
        ...item,
        rotation: item.rotation - 90,
        width: item.depth,
        depth: item.width,
      };
      if (
        gapBehind(item, room) <= 12 &&
        gapBehind(turned, room) > 12 &&
        !items.some(
          (other) => other !== item && other.fixed && isOnItem(other, px, py),
        )
      ) {
        add(
          'tip',
          'comfort',
          `${item.name} : à glisser dans un angle`,
          [item.id],
          2,
        );
      }
    }
    if (wall && role !== 'sofa' && gapBehind(item, room) > 12) {
      add(
        wall === 2 ? 'warning' : 'tip',
        'comfort',
        `${item.name} : à placer dos à un mur`,
        [item.id],
        wall === 2 ? 4 : 1,
      );
    }
  }

  const sofa = withRole('sofa');
  const tv = withRole('tv');
  if (sofa && tv) {
    const toTv = minus(tv, sofa);
    const distance = Math.hypot(toTv.x, toTv.y);
    const sofaTurn = angleBetween(itemDirection(sofa, 0, 1), toTv);
    const tvTurn = angleBetween(itemDirection(tv, 0, 1), minus(sofa, tv));
    const both = [sofa.id, tv.id];
    if (sofaTurn > 40) {
      add(
        'warning',
        'comfort',
        `${sofa.name} ne fait pas face à ${tv.name}`,
        both,
        sofaTurn / 12,
      );
    }
    if (tvTurn > 40) {
      add(
        'warning',
        'comfort',
        `L’écran n’est pas tourné vers ${sofa.name}`,
        [tv.id],
        tvTurn / 12,
      );
    }
    const advice = `(${metres(distance)} m) : pour un écran de 55 pouces, visez 1,80 à 3,50 m`;
    if (distance < 170) {
      add(
        'tip',
        'comfort',
        `Écran un peu près du canapé ${advice}`,
        both,
        (170 - distance) / 20,
      );
    } else if (distance > 380) {
      add(
        'tip',
        'comfort',
        `Écran loin du canapé ${advice}`,
        both,
        (distance - 380) / 20,
      );
    } else if (sofaTurn <= 40 && tvTurn <= 40) {
      add(
        'good',
        'comfort',
        `Canapé et écran face à face, à ${metres(distance)} m`,
      );
    }
  }
  for (const table of items) {
    if (table.type !== 'coffee') continue;
    const near = items.find((item) => item.id === parentId(table));
    if (!near) {
      if (
        sofa &&
        Math.hypot(table.x - sofa.x, table.y - sofa.y) >
          Math.max(sofa.width, sofa.depth) / 2 + 90
      ) {
        add(
          'tip',
          'comfort',
          `${table.name} éloignée du canapé`,
          [table.id],
          2,
        );
      }
      continue;
    }
    const gap =
      toItem(near, table.x, table.y).y - near.depth / 2 - table.depth / 2;
    if (gap < 30) {
      add(
        'tip',
        'comfort',
        `${table.name} trop près du canapé (${Math.round(gap)} cm, 40 à 45 cm idéal)`,
        [table.id],
        2,
      );
    } else if (gap > 65) {
      add(
        'tip',
        'comfort',
        `${table.name} un peu loin du canapé (${Math.round(gap)} cm, 40 à 45 cm idéal)`,
        [table.id],
        (gap - 65) / 15,
      );
    }
  }
  if (sofa) {
    const middle = items.find((item) => item.type === 'coffee') ?? sofa;
    for (const chair of items) {
      if (traitsOf(chair).role !== 'arm') continue;
      const toMiddle = minus(middle, chair);
      const distance = Math.hypot(toMiddle.x, toMiddle.y);
      if (distance > 260) {
        add(
          distance > 350 ? 'warning' : 'tip',
          'comfort',
          `${chair.name} isolé : rapprochez-le du coin salon (moins de 2,5 m) pour converser`,
          [chair.id],
          (distance - 260) / 30,
        );
      } else if (angleBetween(itemDirection(chair, 0, 1), toMiddle) > 70) {
        add(
          'tip',
          'comfort',
          `${chair.name} tourné vers l’extérieur du coin salon`,
          [chair.id],
          2,
        );
      }
    }
  }
  const fridge = withRole('fridge');
  const sink = withRole('sink');
  const stove = withRole('stove');
  if (fridge && sink && stove) {
    const between = (a: Item, b: Item) => Math.hypot(a.x - b.x, a.y - b.y);
    const sum =
      between(fridge, sink) + between(sink, stove) + between(stove, fridge);
    if (sum < 360 || sum > 790) {
      add(
        'warning',
        'comfort',
        `Triangle d’activité de ${metres(sum)} m (réfrigérateur, évier, cuisson) : 3,60 à 7,90 m est le plus pratique`,
        [fridge.id, sink.id, stove.id],
        Math.abs(sum < 360 ? 360 - sum : sum - 790) / 30,
      );
    } else {
      add(
        'good',
        'comfort',
        `Triangle d’activité de ${metres(sum)} m entre réfrigérateur, évier et cuisson`,
      );
    }
    if (between(sink, stove) < 100) {
      add(
        'tip',
        'comfort',
        'Évier et cuisson côte à côte : gardez 40 à 60 cm de plan de travail entre les deux',
        [sink.id, stove.id],
      );
    }
  }
  for (const bed of items) {
    if (traitsOf(bed).role !== 'bed' || bed.width < 120) continue;
    const stands = items.filter(
      (item) => item.type === 'night' && parentId(item) === bed.id,
    );
    if (stands.length < 2) {
      add(
        'tip',
        'comfort',
        `Une table de chevet de chaque côté de ${bed.name} facilite la vie à deux`,
        [bed.id],
      );
    }
  }

  // Light.
  const daylight = windows.filter(({ outside }) => outside);
  const glass =
    daylight.reduce(
      (sum, { opening }) =>
        sum + opening.width * (topOf(opening) - sillOf(opening)),
      0,
    ) / area;
  if (living || room.type === 'cuisine') {
    if (daylight.length === 0) {
      add(
        'warning',
        'light',
        'Aucune fenêtre : prévoyez un éclairage artificiel en plusieurs points',
        [],
        6,
      );
    } else if (glass < 0.1) {
      add(
        'warning',
        'light',
        `Lumière naturelle limitée : les vitrages font ${percent(glass)} de la surface au sol (visez environ 1/6, soit 17 %)`,
      );
    } else if (glass < 0.15) {
      add(
        'tip',
        'light',
        `Vitrages : ${percent(glass)} de la surface au sol, correct (environ 17 % est confortable)`,
      );
    } else {
      add(
        'good',
        'light',
        `Bonne lumière naturelle : vitrages à ${percent(glass)} de la surface au sol`,
      );
    }
  }
  if (!costOnly) {
    for (const { n, opening } of daylight) {
      const degrees = bearing(-n.x, -n.y, north);
      add(
        'info',
        'light',
        `${OPENING_KINDS[opening.kind]} orientée ${directionName(degrees)} : ${DAYLIGHT[directionIndex(degrees)]}`,
      );
    }
  }
  const lamps = items.filter((item) => traitsOf(item).light).length;
  if (room.type === 'sejour' && lamps < 2) {
    add(
      'tip',
      'light',
      'Visez trois sources de lumière : plafonnier, lampadaire et lampe d’appoint',
      [],
      2,
    );
  }
  if (room.type === 'chambre' && !items.some(({ type }) => type === 'night')) {
    add(
      'tip',
      'light',
      'Une lampe de chevet par côté du lit évite d’allumer le plafonnier',
    );
  }
  if (room.type === 'bureau' && lamps === 0) {
    add(
      'tip',
      'light',
      'Ajoutez une lampe de bureau, placée du côté opposé à la main qui écrit',
    );
  }
  for (const item of items) {
    const { role } = traitsOf(item);
    const back = itemDirection(item, 0, -1);
    if (role === 'desk' && daylight.length > 0) {
      const toWindow = daylight
        .map(({ mid }) => minus(mid, item))
        .reduce((a, b) =>
          Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a,
        );
      const angle = angleBetween(back, toWindow);
      if (Math.hypot(toWindow.x, toWindow.y) > 350) {
        add(
          'tip',
          'light',
          `${item.name} loin des fenêtres : rapprochez-le de la lumière du jour`,
          [item.id],
          2,
        );
      } else if (angle > 130) {
        add(
          'warning',
          'light',
          `Fenêtre dans le dos de ${item.name} : reflets sur l’écran`,
          [item.id],
          2,
        );
      } else if (angle < 45) {
        add(
          'tip',
          'light',
          `${item.name} face à la fenêtre : contre-jour possible, un voilage aide`,
          [item.id],
        );
      } else {
        add(
          'good',
          'light',
          `${item.name} reçoit la lumière de côté, idéal pour travailler`,
        );
      }
    }
    if (role === 'tv') {
      let behind = false;
      let opposite = false;
      for (const { mid } of daylight) {
        const toWindow = minus(mid, item);
        if (Math.hypot(toWindow.x, toWindow.y) > 450) continue;
        if (angleBetween(back, toWindow) < 50) behind = true;
        else if (angleBetween(itemDirection(item, 0, 1), toWindow) < 35) {
          opposite = true;
        }
      }
      if (behind) {
        add(
          'warning',
          'light',
          'Fenêtre derrière l’écran : contre-jour fatigant pour les yeux',
          [item.id],
          2,
        );
      } else if (opposite) {
        add(
          'tip',
          'light',
          'Fenêtre face à l’écran : reflets en journée, un voilage ou des rideaux aident',
          [item.id],
        );
      }
    }
  }
  let light: LightMap | null = null;
  if (
    !costOnly &&
    (living || room.type === 'cuisine' || room.type === 'entree')
  ) {
    light = lightMap(room, items, windows);
    if (living) {
      let count = 0;
      let dark = 0;
      let dx = 0;
      let dy = 0;
      light.values.forEach((value, cell) => {
        if (!light!.free[cell]) return;
        count++;
        if (value >= 0.1) return;
        dark++;
        const i = cell % light!.columns;
        dx += box.x0 + (i + 0.5) * light!.cell;
        dy += box.y0 + ((cell - i) / light!.columns + 0.5) * light!.cell;
      });
      const ratio = count > 0 ? dark / count : 0;
      if (ratio > 0.3) {
        add(
          ratio > 0.5 ? 'warning' : 'tip',
          'light',
          `Zone sombre sur ${percent(ratio)} du sol libre : une lampe vers le repère éclairerait cet espace`,
          [],
          4,
          { x: dx / dark, y: dy / dark, label: 'lampe ici' },
        );
      }
    }
  }

  // Feng shui.
  if (living || room.type === 'entree') {
    for (const item of items) {
      const { role, mirror } = traitsOf(item);
      const door = main ? toItem(item, main.mid.x, main.mid.y) : null;
      if (role === 'bed') {
        const back = itemDirection(item, 0, -1);
        const corners = itemCorners(item);
        const underWindow = windows.some((window) => {
          if (-dot(back, window.n) <= 0.9) return false;
          const spots = corners.map(({ x, y }) => along(window, x, y));
          return (
            Math.min(Math.max(...spots), window.length) -
              Math.max(Math.min(...spots), 0) >
            20
          );
        });
        if (gapBehind(item, room) > 12) {
          add(
            'warning',
            'fengshui',
            `${item.name} : la tête de lit devrait s’appuyer sur un mur plein`,
            [item.id],
            2,
          );
        } else if (underWindow) {
          add(
            'warning',
            'fengshui',
            `${item.name} sous une fenêtre : la tête de lit est mieux protégée contre un mur plein`,
            [item.id],
            2,
          );
        }
        if (door) {
          if (door.y > item.depth / 2 && Math.abs(door.x) < item.width / 2) {
            add(
              'warning',
              'fengshui',
              'Pieds du lit dans l’axe de la porte : décalez le lit hors de cet axe',
              [item.id],
              3,
            );
          } else if (door.y < -item.depth / 2 + 30) {
            add(
              'tip',
              'fengshui',
              'Depuis le lit, la porte reste hors de vue : la position de commandement permet de la voir sans être dans son axe',
              [item.id],
              2,
            );
          } else {
            add(
              'good',
              'fengshui',
              `${item.name} en position de commandement : porte visible, hors de son axe`,
            );
          }
        }
      }
      if (role === 'desk' && door) {
        if (door.y > item.depth / 2) {
          add(
            'tip',
            'fengshui',
            `${item.name} : on y est assis dos à la porte, mieux vaut voir l’entrée de la pièce`,
            [item.id],
            3,
          );
        } else {
          add(
            'good',
            'fengshui',
            `${item.name} : on voit la porte en travaillant`,
          );
        }
      }
      if (role === 'sofa') {
        const backed =
          gapBehind(item, room) <= 12 ||
          items.some((other) => {
            if (other === item || traitsOf(other).flat) return false;
            const p = toItem(item, other.x, other.y);
            return (
              p.y < -item.depth / 2 &&
              p.y > -item.depth / 2 - other.depth / 2 - 40 &&
              Math.abs(p.x) < item.width / 2
            );
          });
        if (!backed) {
          add(
            'tip',
            'fengshui',
            `${item.name} : le dos est dans le vide, une console ou une étagère basse derrière l’ancre`,
            [item.id],
            2,
          );
        }
        if (door && door.y < -item.depth / 2) {
          add(
            'tip',
            'fengshui',
            `${item.name} tourne le dos à l’entrée de la pièce`,
            [item.id],
            2,
          );
        }
      }
      if (mirror) {
        const ahead = itemDirection(item, 0, 1);
        for (const bed of items) {
          if (traitsOf(bed).role !== 'bed') continue;
          for (let s = 20; s <= 500; s += 20) {
            if (isOnItem(bed, item.x + ahead.x * s, item.y + ahead.y * s)) {
              add(
                'warning',
                'fengshui',
                `${item.name} face au lit : on évite de se voir depuis le lit`,
                [item.id, bed.id],
                2,
              );
              break;
            }
          }
        }
      }
    }
    for (const door of openings) {
      const { kind } = door.opening;
      if (kind !== 'door' && kind !== 'passage') continue;
      for (const window of windows) {
        if (dot(door.n, window.n) > -0.95) continue;
        const ends = [window.p0, window.p1].map(({ x, y }) =>
          along(door, x, y),
        );
        const from = Math.max(0, Math.min(...ends));
        const to = Math.min(door.length, Math.max(...ends));
        if (to - from < 30) continue;
        const s = (from + to) / 2;
        const a = { x: door.p0.x + door.u.x * s, y: door.p0.y + door.u.y * s };
        const reach = inward(door, window.mid.x, window.mid.y);
        const b = { x: a.x + door.n.x * reach, y: a.y + door.n.y * reach };
        let clear = true;
        for (let t = 0.1; t < 0.95 && clear; t += 0.05) {
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t;
          clear = !solid.some((item) => isOnItem(item, x, y));
        }
        if (clear) {
          add(
            'tip',
            'fengshui',
            'Porte et fenêtre alignées : l’énergie traverse trop vite, une plante ou un meuble entre les deux la ralentit',
            [],
            0,
            { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, label: 'plante ici' },
          );
        }
      }
    }
    if (
      area > 90_000 &&
      room.type !== 'entree' &&
      !items.some(({ type }) => type === 'plant')
    ) {
      add(
        'tip',
        'fengshui',
        'Une plante apporterait l’élément bois et adoucirait la pièce',
      );
    }
    for (const door of openings) {
      if (!door.outside || door.opening.kind !== 'door') continue;
      const { p0, u, n, length } = door;
      const inTheWay = solid.filter((item) => {
        for (let s = 10; s < length; s += 20) {
          for (let d = 20; d <= 100; d += 20) {
            const x = p0.x + u.x * s + n.x * d;
            const y = p0.y + u.y * s + n.y * d;
            if (isOnItem(item, x, y)) return true;
          }
        }
        return false;
      });
      if (inTheWay.length > 0) {
        add(
          'warning',
          'fengshui',
          'Espace encombré juste devant la porte d’entrée : gardez 1 m libre pour accueillir',
          inTheWay.map(({ id }) => id),
          2,
        );
      }
    }
  }

  const scores = { ...penalties };
  let weights = 0;
  let weighted = 0;
  let cost = 0;
  for (const category of Object.keys(penalties) as Array<Category>) {
    const weight = WEIGHTS[category];
    scores[category] = Math.max(0, Math.round(100 - penalties[category]));
    weights += weight;
    weighted += weight * scores[category];
    cost += weight * penalties[category];
  }
  return {
    score: items.length > 0 ? Math.round(weighted / weights) : null,
    scores,
    cost,
    issues,
    flagged,
    blockedZones,
    marks,
    paths,
    unreachable,
    light,
  };
};

/* ---- the report of the plan ---- */

export interface PlanReport {
  readonly score: number | null;
  readonly scores: Readonly<Record<Category, number>> | null;
  readonly rooms: ReadonlyMap<string, RoomReport>;
}

interface Known {
  readonly items: ReadonlyArray<Item>;
  readonly rooms: PlanDocument['rooms'];
  readonly north: number;
  readonly report: RoomReport;
}

// A room whose walls and furniture did not change keeps its report: moving a
// chair only computes one room again.
let known = new Map<string, Known>();

const reportOf = (doc: PlanDocument, room: Room): RoomReport => {
  const items = itemsIn(doc, room);
  const last = known.get(room.id);
  if (
    last &&
    last.rooms === doc.rooms &&
    last.north === doc.north &&
    last.items.length === items.length &&
    last.items.every((item, i) => item === items[i])
  ) {
    return last.report;
  }
  const report = evaluateRoom(roomContext(doc, room), items);
  known.set(room.id, { items, rooms: doc.rooms, north: doc.north, report });
  return report;
};

export const analyzePlan = (doc: PlanDocument): PlanReport => {
  if (known.size > 200) known = new Map();
  const rooms = new Map(
    doc.rooms.map((room) => [room.id, reportOf(doc, room)] as const),
  );
  let total = 0;
  let sum = 0;
  const sums = {} as Record<Category, number>;
  for (const room of doc.rooms) {
    const { score, scores } = rooms.get(room.id)!;
    if (score === null || room.type === 'loggia') continue;
    const { area } = shapeOf(room);
    total += area;
    sum += score * area;
    for (const category of Object.keys(scores) as Array<Category>) {
      sums[category] = (sums[category] ?? 0) + scores[category] * area;
    }
  }
  if (total === 0) return { score: null, scores: null, rooms };
  for (const category of Object.keys(sums) as Array<Category>) {
    sums[category] = Math.round(sums[category] / total);
  }
  return { score: Math.round(sum / total), scores: sums, rooms };
};
