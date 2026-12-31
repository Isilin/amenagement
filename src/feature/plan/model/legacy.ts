import { traitsOf } from './catalog';
import { ROOM_TYPES } from './catalog';
import type {
  Item,
  Opening,
  OpeningKind,
  PlanDocument,
  Point,
  Room,
  RoomType,
} from './types';
import { clamp, turn, uid } from './types';

/**
 * Plans of the former single-page version ("v": 1). A room was a rectangle,
 * with at most one slanted wall and one corner taken out.
 */
type Side = 'n' | 'e' | 's' | 'w';
type Corner = 'nw' | 'ne' | 'se' | 'sw';

interface OldOpening {
  readonly k?: string;
  readonly wall?: string;
  readonly o?: number;
  readonly w?: number;
  readonly inw?: boolean;
  readonly hinge?: string;
  readonly sill?: number;
  readonly oh?: number;
}

interface OldRoom {
  readonly name?: string;
  readonly type?: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly cut?: { e: Side; a: number; b: number };
  readonly notch?: { c: Corner; w: number; h: number };
  readonly op?: ReadonlyArray<OldOpening>;
}

interface OldItem {
  readonly id?: string;
  readonly t?: string;
  readonly name?: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly d: number;
  readonly h: number;
  readonly rot?: number;
  readonly col?: string;
  readonly fix?: boolean;
  readonly on?: string;
}

const KINDS: Readonly<Record<string, OpeningKind>> = {
  door: 'door',
  win: 'window',
  baie: 'french',
  pass: 'passage',
};

const number = (value: unknown, fallback = 0): number => {
  const read = Number(value);
  return Number.isFinite(read) ? read : fallback;
};

/** Corners clockwise from the top left, each with the wall that follows. */
const cornersOf = (room: OldRoom): Array<{ point: Point; wall?: Side }> => {
  const x0 = room.x;
  const y0 = room.y;
  const x1 = room.x + room.w;
  const y1 = room.y + room.h;
  const { cut, notch } = room;
  const inset = (side: Side, end: 'a' | 'b') =>
    cut?.e === side ? number(cut[end]) : 0;
  const nw = { x: x0 + inset('w', 'a'), y: y0 + inset('n', 'a') };
  const ne = { x: x1 - inset('e', 'a'), y: y0 + inset('n', 'b') };
  const se = { x: x1 - inset('e', 'b'), y: y1 - inset('s', 'b') };
  const sw = { x: x0 + inset('w', 'b'), y: y1 - inset('s', 'a') };
  const w = number(notch?.w);
  const h = number(notch?.h);
  // The two walls of a corner taken out had no openings.
  const corner = (name: Corner, point: Point, wall: Side) => {
    if (notch?.c !== name || w < 10 || h < 10) return [{ point, wall }];
    switch (name) {
      case 'nw':
        return [
          { point: { x: x0, y: y0 + h } },
          { point: { x: x0 + w, y: y0 + h } },
          { point: { x: x0 + w, y: y0 }, wall },
        ];
      case 'ne':
        return [
          { point: { x: x1 - w, y: y0 } },
          { point: { x: x1 - w, y: y0 + h } },
          { point: { x: x1, y: y0 + h }, wall },
        ];
      case 'se':
        return [
          { point: { x: x1, y: y1 - h } },
          { point: { x: x1 - w, y: y1 - h } },
          { point: { x: x1 - w, y: y1 }, wall },
        ];
      default:
        return [
          { point: { x: x0 + w, y: y1 } },
          { point: { x: x0 + w, y: y1 - h } },
          { point: { x: x0, y: y1 - h }, wall },
        ];
    }
  };
  return [
    ...corner('nw', nw, 'n'),
    ...corner('ne', ne, 'e'),
    ...corner('se', se, 's'),
    ...corner('sw', sw, 'w'),
  ];
};

const toRoom = (old: OldRoom): Room => {
  const corners = cornersOf(old);
  const points = corners.map(({ point }) => ({
    x: Math.round(point.x * 10) / 10,
    y: Math.round(point.y * 10) / 10,
  }));
  const openings = (old.op ?? []).flatMap((opening): Array<Opening> => {
    const edge = corners.findIndex(({ wall }) => wall === opening.wall);
    const kind = KINDS[opening.k ?? ''];
    if (edge < 0 || !kind) return [];
    const a = points[edge]!;
    const b = points[(edge + 1) % points.length]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const width = Math.min(number(opening.w), length);
    const start = clamp(number(opening.o), 0, Math.max(0, length - width));
    // Offsets went from the left or from the top; walls now go clockwise.
    const backward = opening.wall === 's' || opening.wall === 'w';
    const atSecond = opening.hinge === 'b';
    return [
      {
        id: uid(),
        kind,
        edge,
        offset:
          Math.round((backward ? length - start - width : start) * 10) / 10,
        width,
        hinge: atSecond === backward ? 'start' : 'end',
        inward: opening.inw !== false,
        ...(opening.sill !== undefined && { sill: number(opening.sill) }),
        ...(opening.oh !== undefined && { height: number(opening.oh, 120) }),
      },
    ];
  });
  const type =
    (old.type ?? '') in ROOM_TYPES ? (old.type as RoomType) : 'autre';
  return {
    id: uid(),
    name: String(old.name ?? ROOM_TYPES[type]).slice(0, 60),
    type,
    points,
    openings,
  };
};

const toItem = (old: OldItem): Item => {
  const type = String(old.t ?? 'box').slice(0, 40);
  const from = traitsOf({ type });
  return {
    id: String(old.id ?? uid()).slice(0, 40),
    type,
    name: String(old.name ?? from.name).slice(0, 80),
    x: Math.round(number(old.x) * 10) / 10,
    y: Math.round(number(old.y) * 10) / 10,
    width: clamp(number(old.w, from.width), 1, 1000),
    depth: clamp(number(old.d, from.depth), 1, 1000),
    height: clamp(number(old.h, from.height), 1, 1000),
    rotation: turn(number(old.rot)),
    color: /^#[0-9a-f]{6}$/i.test(old.col ?? '') ? old.col! : from.color,
    fixed: Boolean(old.fix),
    ...(old.on && { on: String(old.on).slice(0, 40) }),
  };
};

/**
 * Reads an exported plan, of this version or of the former one. Null when the
 * text is something else; the server checks the details of a current plan.
 */
export const readPlanFile = (text: string): PlanDocument | null => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  const plan = value as Record<string, unknown> | null;
  if (!plan || !Array.isArray(plan.rooms) || !Array.isArray(plan.items)) {
    return null;
  }
  if (plan.version === 2) return value as PlanDocument;
  if (plan.v !== 1) return null;
  return {
    version: 2,
    north: turn(number(plan.north)),
    ceiling: clamp(number(plan.ceil, 250), 180, 600),
    rooms: (plan.rooms as Array<OldRoom>).map(toRoom),
    items: (plan.items as Array<OldItem>).map(toItem),
  };
};
