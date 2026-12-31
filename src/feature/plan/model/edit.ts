import {
  at,
  cross,
  distanceToSegment,
  dot,
  itemsIn,
  minus,
  readsForward,
  shapeOf,
  signedArea,
  type Edge,
} from './geometry';
import type {
  Item,
  Opening,
  OpeningKind,
  PlanDocument,
  Point,
  Room,
} from './types';
import { clamp, snapTo, uid } from './types';
import { facing, spanOf } from './walls';

/**
 * Changes to a plan. Documents never change in place: each function returns
 * a new one, or the same one when the change makes no sense.
 */

/** Rooms closer than this share their wall. */
const LINK_GAP = 25;
/** Smallest room, in cm². */
const MIN_AREA = 2_500;

const round = (value: number) => Math.round(value * 10) / 10;
const roundPoint = ({ x, y }: Point): Point => ({ x: round(x), y: round(y) });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const wrap = (index: number, count: number) =>
  ((index % count) + count) % count;

/* ---- rooms ---- */

export const replaceRoom = (
  doc: PlanDocument,
  id: string,
  change: (room: Room) => Room,
): PlanDocument => ({
  ...doc,
  rooms: doc.rooms.map((room) => (room.id === id ? change(room) : room)),
});

/**
 * Gives new corners to a room. Openings stay where they are on the plan when
 * their wall gets longer or shorter, and follow it when it moves.
 */
const reshape = (
  room: Room,
  corners: ReadonlyArray<Point>,
  edgeOf: (edge: number, middle: Point) => number = (edge) => edge,
): Room => {
  const points = corners.map(roundPoint);
  const before = shapeOf(room).edges;
  const after = shapeOf({ ...room, points }).edges;
  return {
    ...room,
    points,
    openings: room.openings.map((opening) => {
      const old = before[opening.edge];
      if (!old) return opening;
      const span = spanOf(opening, old);
      const center = (span.from + span.to) / 2;
      const middle = at(old.a, old.u, center);
      const edge = edgeOf(opening.edge, middle);
      const wall = after[edge]!;
      const slid =
        Math.abs(wall.length - old.length) < 0.2 && dot(wall.u, old.u) > 0.9999;
      const along = slid ? center : dot(minus(middle, wall.a), wall.u);
      return {
        ...opening,
        edge,
        offset: round(
          clamp(
            along - opening.width / 2,
            0,
            Math.max(0, wall.length - opening.width),
          ),
        ),
      };
    }),
  };
};

const segmentsCross = (a: Point, b: Point, c: Point, d: Point): boolean => {
  const side = (p: Point, q: Point, r: Point) =>
    Math.sign(cross(minus(q, p), minus(r, p)));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
};

/** Walls that do not cross, around a room of a sensible size. */
export const isValidOutline = (points: ReadonlyArray<Point>): boolean => {
  if (points.length < 3 || signedArea(points) / 2 < MIN_AREA) return false;
  const count = points.length;
  for (let i = 0; i < count; i++) {
    for (let j = i + 2; j < count; j++) {
      if (i === 0 && j === count - 1) continue;
      const a = points[i]!;
      const b = points[(i + 1) % count]!;
      const c = points[j]!;
      const d = points[(j + 1) % count]!;
      if (segmentsCross(a, b, c, d)) return false;
    }
  }
  return true;
};

/** Corners in the order the rest of the application expects. */
export const clockwise = (points: ReadonlyArray<Point>): Array<Point> =>
  signedArea(points) < 0 ? points.toReversed() : [...points];

export const removeCorner = (room: Room, index: number): Room => {
  const count = room.points.length;
  if (count <= 3) return room;
  // The walls on both sides of the corner become one.
  return reshape(
    room,
    room.points.filter((_, i) => i !== index),
    (edge) => wrap(edge >= index ? edge - 1 : edge, count - 1),
  );
};

/** Merges the corners that a change has brought together. */
export const tidyRoom = (room: Room): Room => {
  const { edges } = shapeOf(room);
  if (edges.length <= 3) return room;
  const short = edges.find(({ length }) => length < 1);
  if (!short) return room;
  const merged = removeCorner(room, (short.index + 1) % edges.length);
  // What is left in the middle of a straight wall is no corner.
  const corner = Math.min(short.index, merged.points.length - 1);
  const { turnA } = shapeOf(merged).edges[corner]!;
  return tidyRoom(
    Math.abs(turnA) < 0.001 && merged.points.length > 3
      ? removeCorner(merged, corner)
      : merged,
  );
};

export const insertCorner = (room: Room, index: number, near?: Point): Room => {
  const edge = shapeOf(room).edges[index];
  if (!edge || edge.length < 20) return room;
  const along = near ? dot(minus(near, edge.a), edge.u) : edge.length / 2;
  const cut = clamp(along, 10, edge.length - 10);
  const point = at(edge.a, edge.u, cut);
  return reshape(
    room,
    room.points.toSpliced(index + 1, 0, point),
    (e, middle) => {
      if (e !== index) return e > index ? e + 1 : e;
      return dot(minus(middle, edge.a), edge.u) > cut ? index + 1 : index;
    },
  );
};

/** Moves a wall along its normal; the walls next to it stretch to follow. */
const shiftWall = (room: Room, index: number, by: Point): Room => {
  const { edges } = shapeOf(room);
  const count = edges.length;
  const wall = edges[index]!;
  const previous = edges[wrap(index - 1, count)]!;
  const next = edges[wrap(index + 1, count)]!;
  const away = dot(by, wall.n);
  /** Where the moved wall meets the line of the wall next to it. */
  const meet = (corner: Point, side: Edge): Point =>
    at(corner, side.u, away / dot(side.u, wall.n));
  // In line with the wall that moves, the next one stays: a step appears.
  const stepA = Math.abs(cross(previous.u, wall.u)) < 0.2;
  const stepB = Math.abs(cross(wall.u, next.u)) < 0.2;
  const a = stepA ? at(wall.a, wall.n, away) : meet(wall.a, previous);
  const b = stepB ? at(wall.b, wall.n, away) : meet(wall.b, next);

  const points: Array<Point> = [];
  const starts: Array<number> = [];
  room.points.forEach((point, i) => {
    if (i === index) points.push(...(stepA ? [point, a] : [a]));
    else if (i === (index + 1) % count) {
      points.push(...(stepB ? [b, point] : [b]));
    } else points.push(point);
    starts.push(points.length - 1);
  });
  return reshape(room, points, (edge) => starts[edge]!);
};

interface WallRef {
  readonly room: Room;
  readonly edge: Edge;
}

/** The wall and, from room to room, all those that touch it. */
export const linkedWalls = (
  doc: PlanDocument,
  roomId: string,
  index: number,
): Array<WallRef> => {
  const room = doc.rooms.find(({ id }) => id === roomId);
  const edge = room && shapeOf(room).edges[index];
  if (!edge) return [];
  const found: Array<WallRef> = [{ room, edge }];
  for (let i = 0; i < found.length; i++) {
    const from = found[i]!;
    for (const other of doc.rooms) {
      if (other === from.room) continue;
      for (const candidate of shapeOf(other).edges) {
        if (found.some((wall) => wall.edge === candidate)) continue;
        const shared = facing(from.edge, candidate, LINK_GAP);
        if (shared && shared.to - shared.from > 5) {
          found.push({ room: other, edge: candidate });
        }
      }
    }
  }
  return found;
};

/** Applies room changes, unless one of the rooms becomes impossible. */
const withRooms = (
  doc: PlanDocument,
  changed: ReadonlyMap<string, Room>,
): PlanDocument => {
  for (const room of changed.values()) {
    if (!isValidOutline(room.points)) return doc;
  }
  return {
    ...doc,
    rooms: doc.rooms.map((room) => changed.get(room.id) ?? room),
  };
};

export const moveWall = (
  doc: PlanDocument,
  roomId: string,
  index: number,
  by: Point,
  linked = true,
): PlanDocument => {
  const walls = linked
    ? linkedWalls(doc, roomId, index)
    : linkedWalls(doc, roomId, index).slice(0, 1);
  const changed = new Map<string, Room>();
  for (const { room, edge } of walls) {
    // Two walls of one room in line: only the first can be found again.
    if (!changed.has(room.id)) {
      changed.set(room.id, shiftWall(room, edge.index, by));
    }
  }
  return withRooms(doc, changed);
};

export const moveCorner = (
  doc: PlanDocument,
  roomId: string,
  index: number,
  to: Point,
  linked = true,
): PlanDocument => {
  const from = doc.rooms.find(({ id }) => id === roomId)?.points[index];
  if (!from) return doc;
  const by = minus(to, from);
  const changed = new Map<string, Room>();
  for (const room of doc.rooms) {
    const own = room.id === roomId;
    if (!own && !linked) continue;
    const moves = (point: Point, i: number) =>
      own ? i === index : distance(point, from) < LINK_GAP;
    if (!room.points.some(moves)) continue;
    changed.set(
      room.id,
      reshape(
        room,
        room.points.map((point, i) =>
          moves(point, i) ? { x: point.x + by.x, y: point.y + by.y } : point,
        ),
      ),
    );
  }
  return withRooms(doc, changed);
};

/** Gives a wall its measured length, by moving the wall at its far end. */
export const setWallLength = (
  doc: PlanDocument,
  roomId: string,
  index: number,
  length: number,
  linked = true,
): PlanDocument => {
  const room = doc.rooms.find(({ id }) => id === roomId);
  if (!room || length < 1) return doc;
  const { edges } = shapeOf(room);
  const count = edges.length;
  const wall = edges[index]!;
  // Rooms grow to the right and downwards.
  const forward = readsForward(wall);
  const side = edges[wrap(index + (forward ? 1 : -1), count)]!;
  const by = (length - wall.length) * (forward ? 1 : -1);
  const move = { x: wall.u.x * by, y: wall.u.y * by };
  if (count > 3 && Math.abs(cross(wall.u, side.u)) >= 0.2) {
    return moveWall(doc, roomId, side.index, move, linked);
  }
  const corner = forward ? wall.b : wall.a;
  return moveCorner(
    doc,
    roomId,
    forward ? (index + 1) % count : index,
    { x: corner.x + move.x, y: corner.y + move.y },
    linked,
  );
};

/** Moves a room and what stands in it. */
export const moveRoom = (
  doc: PlanDocument,
  roomId: string,
  by: Point,
): PlanDocument => {
  const room = doc.rooms.find(({ id }) => id === roomId);
  if (!room) return doc;
  const inside = new Set(itemsIn(doc, room).map(({ id }) => id));
  const move = <T extends Point>(point: T): T => ({
    ...point,
    x: round(point.x + by.x),
    y: round(point.y + by.y),
  });
  return {
    ...doc,
    rooms: doc.rooms.map((other) =>
      other === room ? { ...room, points: room.points.map(move) } : other,
    ),
    items: doc.items.map((item) => (inside.has(item.id) ? move(item) : item)),
  };
};

export const addRoom = (doc: PlanDocument, room: Room): PlanDocument => ({
  ...doc,
  rooms: [
    ...doc.rooms,
    { ...room, points: clockwise(room.points).map(roundPoint) },
  ],
});

/** Removes a room with its furniture. */
export const removeRoom = (doc: PlanDocument, roomId: string): PlanDocument => {
  const room = doc.rooms.find(({ id }) => id === roomId);
  if (!room) return doc;
  const inside = new Set(itemsIn(doc, room).map(({ id }) => id));
  return {
    ...doc,
    rooms: doc.rooms.filter((other) => other !== room),
    items: doc.items.filter(({ id }) => !inside.has(id)),
  };
};

/* ---- openings ---- */

export const OPENING_WIDTHS: Readonly<Record<OpeningKind, number>> = {
  door: 80,
  window: 120,
  french: 180,
  passage: 90,
};

export interface WallSpot {
  readonly room: Room;
  readonly edge: Edge;
  /** Distance from the first corner of the wall. */
  readonly along: number;
}

/** The wall nearest to a point, from the room the point is in if any. */
export const nearestWall = (
  rooms: ReadonlyArray<Room>,
  point: Point,
  reach: number,
): WallSpot | null => {
  let best: WallSpot | null = null;
  let bestDistance = reach;
  for (const room of rooms) {
    const shape = shapeOf(room);
    const inside = shape.contains(point.x, point.y);
    for (const edge of shape.edges) {
      const away =
        distanceToSegment(point, edge.a, edge.b) + (inside ? 0 : 0.5);
      if (away >= bestDistance) continue;
      bestDistance = away;
      const along = clamp(dot(minus(point, edge.a), edge.u), 0, edge.length);
      best = { room, edge, along };
    }
  }
  return best;
};

/** An opening centred on a spot, within its wall. */
export const openingAt = (
  { edge, along }: WallSpot,
  opening: Omit<Opening, 'edge' | 'offset'>,
): Opening => ({
  ...opening,
  edge: edge.index,
  offset: round(
    clamp(
      snapTo(along - opening.width / 2),
      0,
      Math.max(0, edge.length - opening.width),
    ),
  ),
});

export const newOpening = (spot: WallSpot, kind: OpeningKind): Opening =>
  openingAt(spot, {
    id: uid(),
    kind,
    width: Math.min(OPENING_WIDTHS[kind], Math.floor(spot.edge.length)),
    hinge: 'start',
    inward: true,
  });

export const putOpening = (
  doc: PlanDocument,
  roomId: string,
  opening: Opening,
): PlanDocument =>
  replaceRoom(doc, roomId, (room) => {
    const edge = shapeOf(room).edges[opening.edge];
    if (!edge) return room;
    const width = clamp(opening.width, 10, Math.max(10, edge.length));
    const kept = {
      ...opening,
      width,
      offset: clamp(opening.offset, 0, Math.max(0, edge.length - width)),
    };
    const known = room.openings.some(({ id }) => id === opening.id);
    return {
      ...room,
      openings: known
        ? room.openings.map((other) => (other.id === opening.id ? kept : other))
        : [...room.openings, kept],
    };
  });

export const removeOpening = (
  doc: PlanDocument,
  roomId: string,
  id: string,
): PlanDocument =>
  replaceRoom(doc, roomId, (room) => ({
    ...room,
    openings: room.openings.filter((opening) => opening.id !== id),
  }));

/* ---- furniture ---- */

export const addItem = (doc: PlanDocument, item: Item): PlanDocument => ({
  ...doc,
  items: [...doc.items, item],
});

export const updateItem = (
  doc: PlanDocument,
  id: string,
  change: Partial<Item>,
): PlanDocument => ({
  ...doc,
  items: doc.items.map((item) =>
    item.id === id ? { ...item, ...change } : item,
  ),
});

/** Moves an item, and what stands on it. */
export const moveItem = (
  doc: PlanDocument,
  id: string,
  place: Partial<Pick<Item, 'x' | 'y' | 'rotation'>>,
): PlanDocument => {
  const item = doc.items.find((other) => other.id === id);
  if (!item) return doc;
  const dx = (place.x ?? item.x) - item.x;
  const dy = (place.y ?? item.y) - item.y;
  return {
    ...doc,
    items: doc.items.map((other) => {
      if (other === item) return { ...item, ...place };
      return other.on === id
        ? { ...other, x: other.x + dx, y: other.y + dy }
        : other;
    }),
  };
};

export const removeItem = (doc: PlanDocument, id: string): PlanDocument => ({
  ...doc,
  items: doc.items.flatMap((item) => {
    if (item.id === id) return [];
    if (item.on !== id) return [item];
    const { on: _, ...rest } = item;
    return [rest];
  }),
});

/** Applies a layout proposed by the optimiser. */
export const placeItems = (
  doc: PlanDocument,
  places: Readonly<Record<string, Pick<Item, 'x' | 'y' | 'rotation'>>>,
): PlanDocument => ({
  ...doc,
  items: doc.items.map((item) => {
    const place = places[item.id];
    return place ? { ...item, ...place } : item;
  }),
});
