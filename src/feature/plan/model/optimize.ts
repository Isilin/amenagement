import { evaluateRoom, roomContext } from './analysis';
import { traitsOf } from './catalog';
import { gapBehind, itemDirection, itemsIn, shapeOf } from './geometry';
import { clampInside, randomPlace, type Place, type Random } from './placement';
import { parentsOf, placeInSlot } from './relations';
import type { Item, PlanDocument } from './types';
import { roomById, snapTo, turn } from './types';

export interface Proposal {
  readonly score: number;
  readonly places: Readonly<Record<string, Place>>;
}

export interface Optimization {
  readonly roomId: string;
  /** Score of the room as it is. */
  readonly current: number;
  /** Best first; empty when nothing in the room may move. */
  readonly proposals: ReadonlyArray<Proposal>;
}

const RESTARTS = 6;
const HOT = 25;
const COLD = 0.3;
/** Mean distance in cm under which two layouts are the same. */
const ALIKE = 35;

/**
 * Looks for better layouts of a room by simulated annealing. Chairs, night
 * stands and the like follow their table or bed; fixed items stay.
 */
export const optimizeRoom = (
  doc: PlanDocument,
  roomId: string,
  {
    random = Math.random,
    onProgress,
  }: { random?: Random; onProgress?: (ratio: number) => void } = {},
): Optimization => {
  const room = roomById(doc, roomId);
  const start = room ? itemsIn(doc, room) : [];
  if (!room || start.length === 0) return { roomId, current: 0, proposals: [] };

  const shape = shapeOf(room);
  const context = roomContext(doc, room);
  const current = evaluateRoom(context, start).score ?? 0;
  const parents = parentsOf(start);
  const indexOf = new Map(start.map((item, i) => [item.id, i]));
  const movable = start.flatMap((item, i) =>
    item.fixed || parents.has(item.id) ? [] : [i],
  );
  if (movable.length === 0) return { roomId, current, proposals: [] };

  const followers = start.flatMap((child, i) => {
    const parent = parents.get(child.id);
    return parent && !child.fixed
      ? [{ i, parent: indexOf.get(parent.id)!, slot: parent.slot }]
      : [];
  });
  const settle = (items: Array<Item>) => {
    for (const { i, parent, slot } of followers) {
      const place = placeInSlot(items[i]!, items[parent]!, slot);
      if (place) items[i] = { ...items[i]!, ...place };
    }
    return items;
  };
  const costOf = (items: ReadonlyArray<Item>) =>
    evaluateRoom(context, items, { costOnly: true, parents }).cost;
  const spread = () => (random() + random() + random() - 1.5) * 1.6;
  const pick = () => movable[Math.floor(random() * movable.length)]!;

  const change = (items: ReadonlyArray<Item>): Array<Item> => {
    const next = [...items];
    const i = pick();
    const item = next[i]!;
    const move = random();
    if (move < 0.32) {
      next[i] = randomPlace(item, shape, random);
    } else if (move < 0.72) {
      if (gapBehind(item, room) < 4) {
        // Against a wall: slide along it.
        const side = itemDirection(item, 1, 0);
        const by = spread() * 40;
        const straight = item.rotation % 90 === 0;
        const x = item.x + side.x * by;
        const y = item.y + side.y * by;
        const across = Math.abs(side.x) > 0.5;
        next[i] = clampInside(
          {
            ...item,
            x: straight && across ? snapTo(x) : x,
            y: straight && !across ? snapTo(y) : y,
          },
          shape,
        );
      } else {
        next[i] = clampInside(
          {
            ...item,
            x: snapTo(item.x + spread() * 30),
            y: snapTo(item.y + spread() * 30),
          },
          shape,
        );
      }
    } else if (move < 0.86) {
      const rotation = turn(item.rotation + (random() < 0.5 ? 90 : 270));
      next[i] = clampInside({ ...item, rotation }, shape);
    } else {
      const j = pick();
      const other = next[j]!;
      if (j !== i) {
        const swap = traitsOf(item).wall && traitsOf(other).wall;
        next[i] = clampInside(
          {
            ...item,
            x: other.x,
            y: other.y,
            rotation: swap ? other.rotation : item.rotation,
          },
          shape,
        );
        next[j] = clampInside(
          {
            ...other,
            x: item.x,
            y: item.y,
            rotation: swap ? item.rotation : other.rotation,
          },
          shape,
        );
      }
    }
    return settle(next);
  };

  const steps = Math.min(800, 240 + movable.length * 60);
  const found: Array<{ cost: number; items: ReadonlyArray<Item> }> = [];
  for (let restart = 0; restart < RESTARTS; restart++) {
    let items = [...start];
    if (restart > 0) {
      for (const i of movable) items[i] = randomPlace(items[i]!, shape, random);
    }
    items = settle(items);
    let cost = costOf(items);
    let best = { cost, items };
    for (let step = 0; step < steps; step++) {
      const heat = HOT * (COLD / HOT) ** (step / steps);
      const next = change(items);
      const nextCost = costOf(next);
      if (nextCost <= cost || random() < Math.exp((cost - nextCost) / heat)) {
        items = next;
        cost = nextCost;
        if (cost < best.cost) best = { cost, items };
      }
      if (step % 40 === 0) {
        onProgress?.((restart * steps + step) / (RESTARTS * steps));
      }
    }
    found.push(best);
  }

  const kept: Array<ReadonlyArray<Item>> = [];
  for (const { items } of found.toSorted((a, b) => a.cost - b.cost)) {
    const distinct = kept.every((other) => {
      const total = movable.reduce(
        (sum, i) =>
          sum +
          Math.hypot(items[i]!.x - other[i]!.x, items[i]!.y - other[i]!.y),
        0,
      );
      return total / movable.length > ALIKE;
    });
    if (distinct) kept.push(items);
    if (kept.length === 3) break;
  }
  const proposals = kept
    .map((items) => ({
      score: evaluateRoom(context, items, { parents }).score ?? 0,
      places: Object.fromEntries(
        items.map(({ id, x, y, rotation }) => [id, { x, y, rotation }]),
      ),
    }))
    .toSorted((a, b) => b.score - a.score);
  return { roomId, current, proposals };
};
