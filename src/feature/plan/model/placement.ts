import { evaluateRoom, roomContext } from './analysis';
import { makeItem, traitsOf } from './catalog';
import {
  at,
  dot,
  halfExtent,
  itemCorners,
  itemsIn,
  minus,
  rotationAgainst,
  shapeOf,
  type Shape,
} from './geometry';
import { parentsOf, placeInSlot, slotsAround } from './relations';
import type { Item, PlanDocument, Room } from './types';
import { clamp, snapTo } from './types';

export type Random = () => number;
export type Place = Pick<Item, 'x' | 'y' | 'rotation'>;

const RIGHT = { x: 1, y: 0 };
const DOWN = { x: 0, y: 1 };

/** Pushes an item back inside the walls of a room. */
export const clampInside = (item: Item, shape: Shape): Item => {
  const { box, edges } = shape;
  const w = halfExtent(item, RIGHT);
  const h = halfExtent(item, DOWN);
  let moved: Item = {
    ...item,
    x:
      box.x1 - box.x0 > 2 * w
        ? clamp(item.x, box.x0 + w, box.x1 - w)
        : (box.x0 + box.x1) / 2,
    y:
      box.y1 - box.y0 > 2 * h
        ? clamp(item.y, box.y0 + h, box.y1 - h)
        : (box.y0 + box.y1) / 2,
  };
  for (let round = 0; round < 4; round++) {
    const corners = itemCorners(moved);
    let least: { depth: number; x: number; y: number } | null = null;
    for (const { a, u, n, length } of edges) {
      const spots = corners.map((corner) => dot(minus(corner, a), u));
      if (Math.max(...spots) < 1 || Math.min(...spots) > length - 1) continue;
      const depth = -Math.min(
        ...corners.map((corner) => dot(minus(corner, a), n)),
      );
      // Deeper than its own size, the item is simply behind that wall.
      if (depth < 0.01 || depth > 2 * halfExtent(moved, n)) continue;
      if (!least || depth < least.depth) least = { depth, x: n.x, y: n.y };
    }
    if (!least) break;
    moved = {
      ...moved,
      x: moved.x + least.x * least.depth,
      y: moved.y + least.y * least.depth,
    };
  }
  return moved;
};

/** Somewhere in the room, mostly against a wall for what goes there. */
export const randomPlace = (item: Item, shape: Shape, random: Random): Item => {
  const { box, edges } = shape;
  if (traitsOf(item).wall && random() < 0.85) {
    let rest = random() * edges.reduce((sum, { length }) => sum + length, 0);
    let wall = edges[0]!;
    for (const edge of edges) {
      wall = edge;
      if (rest < edge.length) break;
      rest -= edge.length;
    }
    const room = wall.length - item.width;
    const pick = random();
    let from = room / 2;
    if (room > 0) {
      if (pick < 0.2) from = 0;
      else if (pick < 0.4) from = room;
      else from = snapTo(random() * room);
    }
    const spot = at(
      wall.a,
      wall.u,
      from + item.width / 2,
      wall.n,
      item.depth / 2 + 1,
    );
    return clampInside(
      { ...item, ...spot, rotation: rotationAgainst(wall) },
      shape,
    );
  }
  const turned = { ...item, rotation: Math.floor(random() * 4) * 90 };
  const w = halfExtent(turned, RIGHT);
  const h = halfExtent(turned, DOWN);
  for (let k = 0; k < 6; k++) {
    turned.x = snapTo(
      box.x0 + w + random() * Math.max(0, box.x1 - box.x0 - 2 * w),
    );
    turned.y = snapTo(
      box.y0 + h + random() * Math.max(0, box.y1 - box.y0 - 2 * h),
    );
    if (shape.contains(turned.x, turned.y)) break;
  }
  return clampInside(turned, shape);
};

/** The best place of a new item: with its table or bed, or where it fits. */
export const placeNewItem = (
  doc: PlanDocument,
  room: Room,
  type: string,
  more: Partial<Item> = {},
  random: Random = Math.random,
): Item => {
  const shape = shapeOf(room);
  const item = makeItem(type, { ...shape.center, ...more });
  const items = itemsIn(doc, room);
  const parents = parentsOf(items);
  const siblings = items.filter((other) => other.type === type);
  for (const role of traitsOf(item).parent ?? []) {
    for (const parent of items) {
      if (traitsOf(parent).role !== role) continue;
      const used = siblings.filter(
        ({ id }) => parents.get(id)?.id === parent.id,
      ).length;
      if (used >= slotsAround(item, parent).length) continue;
      const place = placeInSlot(item, parent, used);
      if (place) return { ...item, ...place };
    }
  }
  if (items.length >= 60) return clampInside(item, shape);

  const context = roomContext(doc, room);
  let best = clampInside(item, shape);
  let bestCost = Infinity;
  for (let k = 0; k < 70; k++) {
    const candidate = randomPlace(item, shape, random);
    const { cost } = evaluateRoom(context, [...items, candidate], {
      costOnly: true,
    });
    if (cost < bestCost) {
      bestCost = cost;
      best = candidate;
    }
  }
  return best;
};
