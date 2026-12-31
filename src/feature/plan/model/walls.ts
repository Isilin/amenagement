import { at, cross, dot, minus, shapeOf, type Edge } from './geometry';
import type { Opening, PlanDocument, Point, Room } from './types';

/** Outer walls, and the thin wall drawn between two rooms that touch. */
const OUTER = 20;
const THIN = 8;
/** Farther apart than this, two rooms do not share a wall. */
const SHARED_GAP = 40;

/** A straight piece of wall: a box standing along the direction u. */
export interface WallPiece {
  readonly a: Point;
  readonly u: Point;
  /** Direction of the thickness, away from the room. */
  readonly o: Point;
  readonly from: number;
  readonly to: number;
  readonly near: number;
  readonly far: number;
  readonly bottom: number;
  readonly top: number;
}

/** An opening, as seen from one of the rooms it leads to. */
export interface RoomOpening {
  readonly opening: Opening;
  readonly owner: Room;
  readonly edge: Edge;
  /** Its ends on the wall of this room. */
  readonly p0: Point;
  readonly p1: Point;
  readonly u: Point;
  /** Into this room. */
  readonly n: Point;
  /** Into the room that owns the opening. */
  readonly ownerN: Point;
  readonly length: number;
  readonly mid: Point;
  readonly rooms: ReadonlyArray<Room>;
  /** Lets daylight in: a loggia counts as outside. */
  readonly outside: boolean;
}

export interface Structure {
  /** Each opening once, from the room that owns it. */
  readonly openings: ReadonlyArray<RoomOpening>;
  readonly byRoom: ReadonlyMap<string, ReadonlyArray<RoomOpening>>;
  readonly walls: ReadonlyArray<WallPiece>;
  readonly ceiling: number;
}

export const sillOf = (opening: Opening): number =>
  opening.kind === 'window' ? (opening.sill ?? 95) : 0;

export const topOf = (opening: Opening): number => {
  if (opening.kind === 'window') {
    return sillOf(opening) + (opening.height ?? 120);
  }
  return opening.height ?? (opening.kind === 'french' ? 215 : 205);
};

/** Where an opening stands on its wall, kept within the wall. */
export const spanOf = (
  opening: Opening,
  edge: Edge,
): { from: number; to: number } => {
  const width = Math.min(opening.width, edge.length);
  const from = Math.max(0, Math.min(opening.offset, edge.length - width));
  return { from, to: from + width };
};

/**
 * How two walls of different rooms face each other: the gap between them and
 * the part of the first one they share. Null when they do not.
 */
export const facing = (
  edge: Edge,
  other: Edge,
  maxGap = SHARED_GAP,
): { gap: number; from: number; to: number } | null => {
  if (dot(edge.n, other.n) > -0.9999) return null;
  const gap = -dot(minus(other.a, edge.a), edge.n);
  if (gap < -2 || gap > maxGap) return null;
  const from = Math.max(0, dot(minus(other.b, edge.a), edge.u));
  const to = Math.min(edge.length, dot(minus(other.a, edge.a), edge.u));
  return to - from > 1 ? { gap: Math.max(0, gap), from, to } : null;
};

type Span = readonly [number, number];

const without = (
  whole: Span,
  cuts: ReadonlyArray<Span>,
): ReadonlyArray<Span> => {
  let left: ReadonlyArray<Span> = [whole];
  for (const [a, b] of cuts) {
    left = left.flatMap(([x, y]): Array<Span> => {
      if (b <= x || a >= y) return [[x, y]];
      return [
        ...(a > x ? [[x, a] as const] : []),
        ...(b < y ? [[b, y] as const] : []),
      ];
    });
  }
  return left.filter(([a, b]) => b - a > 0.5);
};

/** How far an outer wall runs past a corner to close it. */
const overrun = (angle: number): number => {
  if (angle <= 0.01) return 0;
  const miter = OUTER * Math.tan(angle / 2);
  return angle <= Math.PI / 2 + 0.01
    ? miter
    : Math.min(miter, OUTER / Math.sin(Math.min(angle, 3)));
};

const wallsOf = (doc: PlanDocument): Array<WallPiece> => {
  const walls: Array<WallPiece> = [];
  doc.rooms.forEach((room, roomIndex) => {
    for (const edge of shapeOf(room).edges) {
      if (edge.length < 0.5) continue;
      const shared = doc.rooms.flatMap((other, otherIndex) =>
        other === room
          ? []
          : shapeOf(other).edges.flatMap((candidate) => {
              const found =
                candidate.length < 0.5 ? null : facing(edge, candidate, 25);
              return found ? [{ ...found, otherIndex }] : [];
            }),
      );
      const piece = {
        a: edge.a,
        u: edge.u,
        o: { x: -edge.n.x, y: -edge.n.y },
        bottom: 0,
        top: doc.ceiling,
      };
      for (const [from, to] of without(
        [0, edge.length],
        shared.map((part) => [part.from, part.to]),
      )) {
        const whole = from === 0 && to === edge.length;
        // A sliver between two shared walls is only their junction.
        if (to - from < 6 && !whole) continue;
        walls.push({
          ...piece,
          from: from === 0 ? -overrun(edge.turnA) : from,
          to: to === edge.length ? to + overrun(edge.turnB) : to,
          near: 0,
          far: OUTER,
        });
      }
      for (const { from, to, gap, otherIndex } of shared) {
        // Both rooms see a shared wall: the first one draws it.
        if (otherIndex < roomIndex) continue;
        const thin = gap < 4;
        const join = thin ? THIN / 2 : Math.min(gap, THIN);
        walls.push({
          ...piece,
          from: from === 0 ? -join : from,
          to: to === edge.length ? to + join : to,
          near: thin ? -THIN / 2 : 0,
          far: thin ? THIN / 2 : gap,
        });
      }
    }
  });
  return walls;
};

/** Opens the walls that an opening goes through. */
const cut = (
  walls: ReadonlyArray<WallPiece>,
  { opening, edge, p0, p1 }: RoomOpening,
): Array<WallPiece> =>
  walls.flatMap((wall) => {
    if (Math.abs(cross(wall.u, edge.u)) > 0.001) return [wall];
    const away = dot(minus(p0, wall.a), wall.o);
    if (away < wall.near - 30 || away > wall.far + 30) return [wall];
    const s0 = dot(minus(p0, wall.a), wall.u);
    const s1 = dot(minus(p1, wall.a), wall.u);
    const from = Math.max(wall.from, Math.min(s0, s1));
    const to = Math.min(wall.to, Math.max(s0, s1));
    if (to - from <= 0.5) return [wall];
    return [
      { ...wall, to: from },
      { ...wall, from: to },
      { ...wall, from, to, top: Math.min(wall.top, sillOf(opening)) },
      { ...wall, from, to, bottom: Math.max(wall.bottom, topOf(opening)) },
    ].filter(
      (part) => part.to - part.from > 0.5 && part.top - part.bottom > 0.5,
    );
  });

const makeStructure = (doc: PlanDocument): Structure => {
  const openings: Array<RoomOpening> = [];
  const byRoom = new Map<string, Array<RoomOpening>>(
    doc.rooms.map((room) => [room.id, []]),
  );

  for (const owner of doc.rooms) {
    const { edges } = shapeOf(owner);
    for (const opening of owner.openings) {
      const edge = edges[opening.edge];
      if (!edge || edge.length < 1) continue;
      const { from, to } = spanOf(opening, edge);
      const seen = [{ room: owner, edge, gap: 0 }];
      for (const room of doc.rooms) {
        if (room === owner) continue;
        for (const candidate of shapeOf(room).edges) {
          const found = facing(edge, candidate);
          if (
            found &&
            Math.min(to, found.to) - Math.max(from, found.from) >= 10
          ) {
            seen.push({ room, edge: candidate, gap: found.gap });
            break;
          }
        }
      }
      const rooms = seen.map(({ room }) => room);
      const outside = rooms.filter(({ type }) => type !== 'loggia').length < 2;
      for (const { room, edge: wall, gap } of seen) {
        const p0 = at(edge.a, edge.u, from, edge.n, -gap);
        const p1 = at(edge.a, edge.u, to, edge.n, -gap);
        const view: RoomOpening = {
          opening,
          owner,
          edge: wall,
          p0,
          p1,
          u: edge.u,
          n: wall.n,
          ownerN: edge.n,
          length: to - from,
          mid: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 },
          rooms,
          outside,
        };
        if (room === owner) openings.push(view);
        byRoom.get(room.id)?.push(view);
      }
    }
  }

  return {
    openings,
    byRoom,
    walls: openings.reduce(cut, wallsOf(doc)),
    ceiling: doc.ceiling,
  };
};

const structures = new WeakMap<
  PlanDocument['rooms'],
  { ceiling: number; structure: Structure }
>();

/** Walls and openings of the plan, computed once per set of rooms. */
export const structureOf = (doc: PlanDocument): Structure => {
  const known = structures.get(doc.rooms);
  if (known?.ceiling === doc.ceiling) return known.structure;
  const structure = makeStructure(doc);
  structures.set(doc.rooms, { ceiling: doc.ceiling, structure });
  return structure;
};

/** The four corners of a piece of wall, seen from above. */
export const wallCorners = ({
  a,
  u,
  o,
  from,
  to,
  near,
  far,
}: WallPiece): Array<Point> => [
  at(a, u, from, o, near),
  at(a, u, to, o, near),
  at(a, u, to, o, far),
  at(a, u, from, o, far),
];
