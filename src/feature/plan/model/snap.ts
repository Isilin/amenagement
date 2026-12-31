import {
  at,
  cross,
  dot,
  halfExtent,
  minus,
  rotationAgainst,
  shapeOf,
  type Edge,
} from './geometry';
import type { Item, PlanDocument, Point, Room } from './types';
import { snapTo } from './types';

/** A line of the plan something has been aligned with. */
export type Guide = { readonly x: number } | { readonly y: number };

export interface Snapped<T> {
  readonly value: T;
  readonly guides: ReadonlyArray<Guide>;
}

const nearest = (
  value: number,
  candidates: Iterable<number>,
  reach: number,
): number | null => {
  let best: number | null = null;
  let bestDistance = reach;
  for (const candidate of candidates) {
    const away = Math.abs(candidate - value);
    if (away < bestDistance) {
      bestDistance = away;
      best = candidate;
    }
  }
  return best;
};

const cornersOf = (
  doc: PlanDocument,
  keep: (room: Room, index: number) => boolean = () => true,
): Array<Point> =>
  doc.rooms.flatMap((room) => room.points.filter((_, i) => keep(room, i)));

/** Aligns a point with the corners of the rooms, or with a 5 cm grid. */
export const snapPoint = (
  point: Point,
  corners: ReadonlyArray<Point>,
  reach: number,
): Snapped<Point> => {
  const x = nearest(
    point.x,
    corners.map((corner) => corner.x),
    reach,
  );
  const y = nearest(
    point.y,
    corners.map((corner) => corner.y),
    reach,
  );
  return {
    value: { x: x ?? snapTo(point.x), y: y ?? snapTo(point.y) },
    guides: [
      ...(x === null ? [] : [{ x } as const]),
      ...(y === null ? [] : [{ y } as const]),
    ],
  };
};

export const allCorners = (doc: PlanDocument): Array<Point> => cornersOf(doc);

export const otherCorners = (
  doc: PlanDocument,
  roomId: string,
  index: number,
): Array<Point> =>
  cornersOf(doc, (room, i) => room.id !== roomId || i !== index);

/** How far a wall moves along its normal, lined up with the other walls. */
export const snapWallMove = (
  doc: PlanDocument,
  moving: ReadonlyArray<Edge>,
  by: number,
  reach: number,
): Snapped<number> => {
  const wall = moving[0]!;
  const lines = doc.rooms.flatMap((room) =>
    shapeOf(room).edges.flatMap((edge) =>
      moving.includes(edge) || Math.abs(cross(edge.u, wall.u)) > 0.001
        ? []
        : [dot(minus(edge.a, wall.a), wall.n)],
    ),
  );
  const line = nearest(by, lines, reach);
  if (line === null) return { value: snapTo(by), guides: [] };
  const spot = at(wall.a, wall.n, line);
  if (Math.abs(wall.u.x) < 0.001)
    return { value: line, guides: [{ x: spot.x }] };
  if (Math.abs(wall.u.y) < 0.001)
    return { value: line, guides: [{ y: spot.y }] };
  return { value: line, guides: [] };
};

/** Lines up the walls of a moving room with those of the others. */
export const snapRoomMove = (
  doc: PlanDocument,
  room: Room,
  by: Point,
  reach: number,
): Snapped<Point> => {
  const others = cornersOf(doc, (other) => other.id !== room.id);
  const align = (axis: 'x' | 'y') => {
    const offsets = room.points.flatMap((point) =>
      others.map((other) => other[axis] - point[axis]),
    );
    const move = nearest(by[axis], offsets, reach);
    if (move === null) return { move: snapTo(by[axis]), lines: [] };
    const lines = room.points
      .map((point) => point[axis] + move)
      .filter((line) =>
        others.some((other) => Math.abs(other[axis] - line) < 0.1),
      );
    return { move, lines: [...new Set(lines)] };
  };
  const x = align('x');
  const y = align('y');
  return {
    value: { x: x.move, y: y.move },
    guides: [
      ...x.lines.map((line) => ({ x: line })),
      ...y.lines.map((line) => ({ y: line })),
    ],
  };
};

const REACH = 12;
/** The back of an item turns to a wall it is nearly parallel to. */
const TURN = 25;

/** Puts an item flush with the walls it comes close to. */
export const snapItem = (
  item: Item,
  to: Point,
  room: Room | undefined,
): Pick<Item, 'x' | 'y' | 'rotation'> => {
  let place = { x: snapTo(to.x), y: snapTo(to.y), rotation: item.rotation };
  if (!room) return place;

  const walls: Array<{ edge: Edge; away: number }> = [];
  for (const edge of shapeOf(room).edges) {
    const spot = minus(place, edge.a);
    const along = dot(spot, edge.u);
    const reach = halfExtent({ ...item, ...place }, edge.u);
    if (along < -reach || along > edge.length + reach) continue;
    const slanted = Math.min(Math.abs(edge.u.x), Math.abs(edge.u.y)) > 0.01;
    if (slanted) {
      const rotation = rotationAgainst(edge);
      const turned = Math.abs(
        ((((item.rotation - rotation) % 360) + 540) % 360) - 180,
      );
      const gap = dot(spot, edge.n) - item.depth / 2;
      if (turned > TURN || gap > REACH + 3 || gap < -item.depth / 2) continue;
      if (along < 0 || along > edge.length) continue;
      place = {
        ...at(edge.a, edge.u, along, edge.n, item.depth / 2 + 1),
        rotation,
      };
      return place;
    }
    const gap = dot(spot, edge.n) - halfExtent({ ...item, ...place }, edge.n);
    if (Math.abs(gap) < REACH) walls.push({ edge, away: gap });
  }
  // The nearest wall on each axis.
  walls.sort((a, b) => Math.abs(a.away) - Math.abs(b.away));
  const done = { x: false, y: false };
  for (const { edge, away } of walls) {
    const axis = Math.abs(edge.n.x) > 0.5 ? 'x' : 'y';
    if (done[axis]) continue;
    done[axis] = true;
    place = { ...place, [axis]: place[axis] - edge.n[axis] * away };
  }
  return place;
};
