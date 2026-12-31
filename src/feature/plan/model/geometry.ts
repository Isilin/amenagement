import type { Item, PlanDocument, Point, Room } from './types';

/** A wall of a room, from one inner corner to the next. */
export interface Edge {
  readonly index: number;
  readonly a: Point;
  readonly b: Point;
  readonly length: number;
  /** Direction from a to b. */
  readonly u: Point;
  /** Direction into the room. */
  readonly n: Point;
  /** Angle turned at each end, in radians: positive on a convex corner. */
  readonly turnA: number;
  readonly turnB: number;
}

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface Shape {
  readonly edges: ReadonlyArray<Edge>;
  readonly area: number;
  readonly center: Point;
  readonly box: Box;
  /** Inside the room, or within `margin` cm of its walls. */
  readonly contains: (x: number, y: number, margin?: number) => boolean;
}

export const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const cross = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const minus = (a: Point, b: Point): Point => ({
  x: a.x - b.x,
  y: a.y - b.y,
});
/** The point at `along` from a, then `aside` from there. */
export const at = (
  a: Point,
  u: Point,
  along: number,
  n: Point = u,
  aside = 0,
): Point => ({
  x: a.x + u.x * along + n.x * aside,
  y: a.y + u.y * along + n.y * aside,
});

/** Twice the signed area: positive when clockwise on the screen. */
export const signedArea = (points: ReadonlyArray<Point>): number =>
  points.reduce(
    (sum, point, i) => sum + cross(point, points[(i + 1) % points.length]!),
    0,
  );

export const boxOf = (points: ReadonlyArray<Point>): Box => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
};

/** Distance from a point to the segment ab. */
export const distanceToSegment = (p: Point, a: Point, b: Point): number => {
  const ab = minus(b, a);
  const square = dot(ab, ab);
  const t = square
    ? Math.max(0, Math.min(1, dot(minus(p, a), ab) / square))
    : 0;
  return Math.hypot(p.x - a.x - ab.x * t, p.y - a.y - ab.y * t);
};

const makeShape = (points: ReadonlyArray<Point>): Shape => {
  const count = points.length;
  const directions = points.map((a, i) => {
    const d = minus(points[(i + 1) % count]!, a);
    const length = Math.hypot(d.x, d.y);
    return length > 0
      ? { length, u: { x: d.x / length, y: d.y / length } }
      : { length: 0, u: { x: 1, y: 0 } };
  });
  const angleBetween = (from: Point, to: Point) =>
    Math.atan2(cross(from, to), dot(from, to));
  const edges = points.map((a, index): Edge => {
    const { length, u } = directions[index]!;
    return {
      index,
      a,
      b: points[(index + 1) % count]!,
      length,
      u,
      n: { x: -u.y, y: u.x },
      turnA: angleBetween(directions[(index + count - 1) % count]!.u, u),
      turnB: angleBetween(u, directions[(index + 1) % count]!.u),
    };
  });

  const double = signedArea(points);
  const box = boxOf(points);
  const center = double
    ? edges.reduce(
        (sum, { a, b }) => ({
          x: sum.x + ((a.x + b.x) * cross(a, b)) / (3 * double),
          y: sum.y + ((a.y + b.y) * cross(a, b)) / (3 * double),
        }),
        { x: 0, y: 0 },
      )
    : { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };

  const contains = (x: number, y: number, margin = 0): boolean => {
    if (
      x < box.x0 - margin ||
      x > box.x1 + margin ||
      y < box.y0 - margin ||
      y > box.y1 + margin
    ) {
      return false;
    }
    let inside = false;
    for (const { a, b } of edges) {
      if (
        a.y > y !== b.y > y &&
        x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x
      ) {
        inside = !inside;
      }
    }
    return (
      inside ||
      (margin > 0 &&
        edges.some(({ a, b }) => distanceToSegment({ x, y }, a, b) <= margin))
    );
  };

  return { edges, area: Math.abs(double) / 2, center, box, contains };
};

// Documents never change in place: the shape of a list of corners is final.
const shapes = new WeakMap<ReadonlyArray<Point>, Shape>();

export const shapeOf = (room: Room): Shape => {
  let shape = shapes.get(room.points);
  if (!shape) {
    shape = makeShape(room.points);
    shapes.set(room.points, shape);
  }
  return shape;
};

export const roomAt = (
  doc: PlanDocument,
  x: number,
  y: number,
): Room | undefined =>
  doc.rooms.find((room) => shapeOf(room).contains(x, y, 1));

export const itemsIn = (doc: PlanDocument, room: Room): Array<Item> =>
  doc.items.filter((item) => roomAt(doc, item.x, item.y) === room);

export const planBox = (doc: PlanDocument): Box =>
  doc.rooms.length > 0
    ? boxOf(doc.rooms.flatMap((room) => room.points))
    : { x0: 0, y0: 0, x1: 500, y1: 400 };

/** Reads left to right or top to bottom, as people measure a wall. */
export const readsForward = ({ u }: Edge): boolean =>
  Math.abs(u.x) >= Math.abs(u.y) ? u.x > 0 : u.y > 0;

export type Side = 'haut' | 'droite' | 'bas' | 'gauche';

export const sideOf = ({ n }: Pick<Edge, 'n'>): Side => {
  if (Math.abs(n.y) >= Math.abs(n.x)) return n.y > 0 ? 'haut' : 'bas';
  return n.x > 0 ? 'gauche' : 'droite';
};

export const isSlanted = ({ u }: Pick<Edge, 'u'>): boolean =>
  Math.min(Math.abs(u.x), Math.abs(u.y)) > 0.01;

/* ---- furniture ---- */

export type Placed = Pick<Item, 'x' | 'y' | 'width' | 'depth' | 'rotation'>;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Direction of the plan for a direction of the item. */
export const itemDirection = (
  item: Pick<Item, 'rotation'>,
  x: number,
  y: number,
): Point => {
  const c = Math.cos(radians(item.rotation));
  const s = Math.sin(radians(item.rotation));
  return { x: x * c - y * s, y: x * s + y * c };
};

/** Point of the plan for a point of the item (its back is at -depth/2). */
export const toPlan = (item: Placed, x: number, y: number): Point => {
  const d = itemDirection(item, x, y);
  return { x: item.x + d.x, y: item.y + d.y };
};

export const toItem = (item: Placed, x: number, y: number): Point => {
  const c = Math.cos(radians(item.rotation));
  const s = Math.sin(radians(item.rotation));
  const dx = x - item.x;
  const dy = y - item.y;
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
};

export const isOnItem = (item: Placed, x: number, y: number): boolean => {
  const p = toItem(item, x, y);
  return Math.abs(p.x) <= item.width / 2 && Math.abs(p.y) <= item.depth / 2;
};

export const itemCorners = (item: Placed): Array<Point> => {
  const w = item.width / 2;
  const d = item.depth / 2;
  return [
    toPlan(item, -w, -d),
    toPlan(item, w, -d),
    toPlan(item, w, d),
    toPlan(item, -w, d),
  ];
};

/** Half the size of the item along a direction of the plan. */
export const halfExtent = (item: Placed, direction: Point): number =>
  (Math.abs(dot(itemDirection(item, 1, 0), direction)) * item.width +
    Math.abs(dot(itemDirection(item, 0, 1), direction)) * item.depth) /
  2;

/** Angle in degrees between two directions. */
export const angleBetween = (a: Point, b: Point): number =>
  (Math.atan2(Math.abs(cross(a, b)), dot(a, b)) * 180) / Math.PI;

/** Rotation that puts the back of an item against a wall. */
export const rotationAgainst = ({ n }: Pick<Edge, 'n'>): number => {
  const degrees = (Math.atan2(-n.x, n.y) * 180) / Math.PI;
  return Math.round((((degrees % 360) + 360) % 360) * 10) / 10;
};

/** Gap between the back of an item and the wall behind it, 999 if none. */
export const gapBehind = (item: Placed, room: Room): number => {
  const back = itemDirection(item, 0, -1);
  const p = toPlan(item, 0, -item.depth / 2);
  let best = 999;
  for (const edge of shapeOf(room).edges) {
    if (-dot(back, edge.n) < 0.95) continue;
    const along = dot(minus(item, edge.a), edge.u);
    if (
      along < -item.width / 2 + 10 ||
      along > edge.length + item.width / 2 - 10
    ) {
      continue;
    }
    const gap = dot(minus(p, edge.a), edge.n);
    if (gap > -15 && gap < best) best = gap;
  }
  return best;
};

/** Distance to the first wall of the room, in a direction of the plan. */
export const distanceToWall = (
  room: Room,
  from: Point,
  direction: Point,
): number => {
  let best = Infinity;
  for (const { a, b } of shapeOf(room).edges) {
    const edge = minus(b, a);
    const across = cross(direction, edge);
    if (Math.abs(across) < 1e-9) continue;
    const w = minus(a, from);
    const distance = cross(w, edge) / across;
    const along = cross(w, direction) / across;
    if (distance > -0.5 && along >= -1e-6 && along <= 1 + 1e-6) {
      best = Math.min(best, distance);
    }
  }
  return Number.isFinite(best) ? Math.max(0, best) : 0;
};

/** Where a line at height y crosses the room: pairs of x. */
const crossings = (shape: Shape, y: number): Array<[number, number]> => {
  const xs = shape.edges
    .filter(({ a, b }) => a.y > y !== b.y > y)
    .map(({ a, b }) => ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)
    .sort((p, q) => p - q);
  const spans: Array<[number, number]> = [];
  for (let i = 0; i + 1 < xs.length; i += 2) spans.push([xs[i]!, xs[i + 1]!]);
  return spans;
};

const overlap = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) *
  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/**
 * Where to write in a room: the top-most place that covers the least of
 * `obstacles`. In a room too narrow, the widest place.
 */
export const labelSpot = (
  room: Room,
  width: number,
  height: number,
  obstacles: ReadonlyArray<Box> = [],
): Box => {
  const shape = shapeOf(room);
  const { box } = shape;
  const boxAt = (x: number, y: number, w = width): Box => ({
    x0: x,
    y0: y,
    x1: x + w,
    y1: y + height,
  });
  const near = obstacles.filter((obstacle) => overlap(obstacle, box) > 0);
  let best: Box | null = null;
  let cost = Infinity;
  let widest = boxAt(box.x0, box.y0, 0);
  for (let y = box.y0 + 1; y + height < box.y1; y += 10) {
    const low = crossings(shape, y + height);
    for (const [a, b] of crossings(shape, y)) {
      for (const [c, d] of low) {
        const left = Math.max(a, c);
        const right = Math.min(b, d);
        if (right - left > widest.x1 - widest.x0 + 1) {
          widest = boxAt(left, y, right - left);
        }
        for (let x = left; x + width <= right; x += 10) {
          const spot = boxAt(x, y);
          const covered = near.reduce(
            (sum, obstacle) => sum + overlap(spot, obstacle),
            0,
          );
          if (covered < cost) [best, cost] = [spot, covered];
          if (covered === 0) return spot;
        }
      }
    }
  }
  if (best) return best;
  return widest.x1 > widest.x0
    ? widest
    : boxAt(box.x0, box.y0, box.x1 - box.x0);
};
