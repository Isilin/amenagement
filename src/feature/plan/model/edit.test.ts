import { describe, expect, it } from 'vite-plus/test';

import { makeItem } from './catalog';
import {
  insertCorner,
  isValidOutline,
  linkedWalls,
  moveCorner,
  moveItem,
  moveRoom,
  moveWall,
  nearestWall,
  newOpening,
  putOpening,
  removeCorner,
  removeItem,
  removeRoom,
  setWallLength,
  tidyRoom,
} from './edit';
import { shapeOf } from './geometry';
import { rectangle } from './samples';
import type { Item, PlanDocument, Room } from './types';
import { spanOf } from './walls';

const TOP = 0;
const RIGHT = 1;
const BOTTOM = 2;
const LEFT = 3;

const plan = (rooms: Array<Room>, items: Array<Item> = []): PlanDocument => ({
  version: 2,
  north: 0,
  ceiling: 250,
  rooms,
  items,
});

/** Two rooms side by side, sharing the wall x = 400. */
const pair = () => {
  const left = rectangle('Salon', 'sejour', 0, 0, 400, 300, [
    { kind: 'window', edge: TOP, offset: 100, width: 120 },
    { kind: 'door', edge: BOTTOM, offset: 50, width: 80 },
  ]);
  const right = rectangle('Chambre', 'chambre', 400, 0, 300, 300);
  return { left, right, doc: plan([left, right]) };
};

const corners = (room: Room) => room.points.map(({ x, y }) => [x, y]);

/** Middle of an opening, on the plan. */
const middle = (room: Room, index = 0) => {
  const opening = room.openings[index]!;
  const edge = shapeOf(room).edges[opening.edge]!;
  const { from, to } = spanOf(opening, edge);
  const along = (from + to) / 2;
  return [edge.a.x + edge.u.x * along, edge.a.y + edge.u.y * along];
};

describe('walls', () => {
  it('moves the wall that two rooms share for both of them', () => {
    const { left, doc } = pair();
    const [a, b] = moveWall(doc, left.id, RIGHT, { x: 50, y: 30 }).rooms;
    expect(corners(a!)).toEqual([
      [0, 0],
      [450, 0],
      [450, 300],
      [0, 300],
    ]);
    expect(b!.points[0]).toEqual({ x: 450, y: 0 });
    expect(b!.points[3]).toEqual({ x: 450, y: 300 });
  });

  it('moves one room only when walls are not linked', () => {
    const { left, right, doc } = pair();
    const moved = moveWall(doc, left.id, RIGHT, { x: -50, y: 0 }, false);
    expect(moved.rooms[0]!.points[1]!.x).toBe(350);
    expect(moved.rooms[1]).toBe(right);
  });

  it('keeps openings in place when their wall gets longer', () => {
    const { left, doc } = pair();
    const before = [middle(left), middle(left, 1)];
    const [room] = moveWall(doc, left.id, RIGHT, { x: 80, y: 0 }).rooms;
    expect([middle(room!), middle(room!, 1)]).toEqual(before);
  });

  it('keeps openings on the wall that moves', () => {
    const { left, doc } = pair();
    const [room] = moveWall(doc, left.id, TOP, { x: 0, y: -40 }).rooms;
    expect(middle(room!)).toEqual([160, -40]);
  });

  it('makes a step when half a wall moves', () => {
    const room = insertCorner(
      rectangle('Salon', 'sejour', 0, 0, 400, 300),
      TOP,
      { x: 250, y: 0 },
    );
    const [moved] = moveWall(plan([room]), room.id, 1, { x: 0, y: 60 }).rooms;
    expect(corners(moved!)).toEqual([
      [0, 0],
      [250, 0],
      [250, 60],
      [400, 60],
      [400, 300],
      [0, 300],
    ]);
    const [back] = moveWall(plan([moved!]), room.id, 2, { x: 0, y: -60 }).rooms;
    expect(corners(tidyRoom(back!))).toEqual([
      [0, 0],
      [400, 0],
      [400, 300],
      [0, 300],
    ]);
  });

  it('refuses to turn a room inside out', () => {
    const { left, doc } = pair();
    expect(moveWall(doc, left.id, LEFT, { x: 450, y: 0 })).toBe(doc);
  });

  it('follows shared walls from room to room', () => {
    const { left, doc } = pair();
    const below = rectangle('Cuisine', 'cuisine', 0, 300, 700, 200);
    const all = { ...doc, rooms: [...doc.rooms, below] };
    expect(linkedWalls(all, left.id, BOTTOM).map((w) => w.room.name)).toEqual([
      'Salon',
      'Cuisine',
      'Chambre',
    ]);
  });
});

describe('measures', () => {
  it('gives a wall its length by moving the next wall', () => {
    const { left, doc } = pair();
    const [a, b] = setWallLength(doc, left.id, TOP, 432.5).rooms;
    expect(shapeOf(a!).edges[TOP]!.length).toBe(432.5);
    expect(shapeOf(a!).edges[BOTTOM]!.length).toBe(432.5);
    expect(b!.points[0]!.x).toBe(432.5);
  });

  it('grows to the right even for the bottom wall', () => {
    const { left, doc } = pair();
    const [room] = setWallLength(doc, left.id, BOTTOM, 500).rooms;
    expect(room!.points[3]).toEqual({ x: 0, y: 300 });
    expect(room!.points[2]).toEqual({ x: 500, y: 300 });
  });

  it('keeps the slope of a slanted wall', () => {
    const room: Room = {
      ...rectangle('Salon', 'sejour', 0, 0, 400, 300),
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 100 },
        { x: 400, y: 300 },
        { x: 0, y: 300 },
      ],
    };
    const [moved] = setWallLength(plan([room]), room.id, BOTTOM, 500).rooms;
    expect(moved!.points[1]).toEqual({ x: 500, y: 125 });
  });
});

describe('corners', () => {
  it('moves a corner with the one of the room next door', () => {
    const { left, doc } = pair();
    const [a, b] = moveCorner(doc, left.id, 1, { x: 420, y: -10 }).rooms;
    expect(a!.points[1]).toEqual({ x: 420, y: -10 });
    expect(b!.points[0]).toEqual({ x: 420, y: -10 });
  });

  it('keeps openings on their part of a divided wall', () => {
    const { left } = pair();
    const divided = insertCorner(left, TOP, { x: 80, y: 0 });
    expect(divided.openings.map(({ edge }) => edge)).toEqual([1, 3]);
    expect(middle(divided)).toEqual(middle(left));
    const whole = removeCorner(divided, 1);
    expect(whole.points).toEqual(left.points);
    expect(whole.openings).toEqual(left.openings);
  });

  it('removes the first corner without losing the openings', () => {
    const { left } = pair();
    const cut = removeCorner(left, 0);
    expect(cut.points).toHaveLength(3);
    // The window goes to the slanted wall, the door stays at the bottom.
    expect(cut.openings.map(({ edge }) => edge)).toEqual([2, 1]);
  });

  it('knows outlines that cross themselves', () => {
    const { left } = pair();
    expect(isValidOutline(left.points)).toBe(true);
    const [a, b, c, d] = left.points as [never, never, never, never];
    expect(isValidOutline([a, c, b, d])).toBe(false);
  });
});

describe('rooms', () => {
  it('moves or removes a room with its furniture', () => {
    const { left, right, doc } = pair();
    const sofa = makeItem('sofa3', { x: 200, y: 100 });
    const bed = makeItem('bed160', { x: 550, y: 120 });
    const furnished = { ...doc, items: [sofa, bed] };
    const moved = moveRoom(furnished, left.id, { x: -100, y: 20 });
    expect(moved.rooms[0]!.points[0]).toEqual({ x: -100, y: 20 });
    expect(moved.items[0]).toMatchObject({ x: 100, y: 120 });
    expect(moved.items[1]).toBe(bed);
    expect(removeRoom(furnished, right.id).items).toEqual([sofa]);
  });
});

describe('openings', () => {
  it('goes on the nearest wall and stays within it', () => {
    const { left, doc } = pair();
    const spot = nearestWall(doc.rooms, { x: 390, y: 5 }, 40)!;
    expect([spot.room.name, spot.edge.index]).toEqual(['Salon', TOP]);
    const door = newOpening(spot, 'door');
    expect(door.offset).toBe(320);
    const wide = putOpening(doc, left.id, { ...door, width: 900 });
    expect(wide.rooms[0]!.openings.at(-1)).toMatchObject({
      width: 400,
      offset: 0,
    });
    expect(nearestWall(doc.rooms, { x: 200, y: 150 }, 40)).toBeNull();
  });
});

describe('furniture', () => {
  it('carries what stands on an item', () => {
    const table = makeItem('dtable4', { x: 100, y: 100 });
    const lamp = makeItem('lamp', { x: 110, y: 90, on: table.id });
    const doc = plan([], [table, lamp]);
    const moved = moveItem(doc, table.id, { x: 150, y: 80 });
    expect(moved.items[1]).toMatchObject({ x: 160, y: 70 });
    expect(removeItem(doc, table.id).items).toEqual([
      expect.not.objectContaining({ on: table.id }),
    ]);
  });
});
