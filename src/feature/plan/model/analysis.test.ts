import { describe, expect, it } from 'vite-plus/test';

import { analyzePlan } from './analysis';
import { makeItem } from './catalog';
import { itemCorners, shapeOf } from './geometry';
import { optimizeRoom } from './optimize';
import { clampInside, placeNewItem } from './placement';
import { rectangle, samplePlan } from './samples';
import { snapItem, snapRoomMove } from './snap';
import type { Item, PlanDocument, Room } from './types';
import { structureOf } from './walls';

const plan = (rooms: Array<Room>, items: Array<Item> = []): PlanDocument => ({
  version: 2,
  north: 0,
  ceiling: 250,
  rooms,
  items,
});

/** Same numbers on every run. */
const seeded = (seed = 1) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 48271) >>> 0) % 2147483647;
    return state / 2147483647;
  };
};

const bedroom = () =>
  rectangle('Chambre', 'chambre', 0, 0, 360, 340, [
    { kind: 'window', edge: 0, offset: 120, width: 120 },
    { kind: 'door', edge: 2, offset: 20, width: 80 },
  ]);

const messages = (doc: PlanDocument) =>
  analyzePlan(doc)
    .rooms.get(doc.rooms[0]!.id)!
    .issues.map(({ message }) => message);

describe('analysis', () => {
  it('scores the sample plan, room by room', () => {
    const doc = samplePlan();
    const report = analyzePlan(doc);
    expect(report.score).toBeGreaterThan(75);
    for (const room of doc.rooms) {
      expect(report.rooms.get(room.id)!.score).toBeGreaterThan(50);
    }
  });

  it('gives no score to an empty room', () => {
    expect(analyzePlan(plan([bedroom()])).score).toBeNull();
  });

  it('reports furniture that overlaps or leaves the room', () => {
    const table = makeItem('dtable4', { x: 180, y: 170, name: 'Table' });
    const chest = makeItem('box', {
      x: 190,
      y: 170,
      width: 80,
      depth: 80,
      name: 'Coffre',
    });
    const sofa = makeItem('sofa3', { x: 350, y: 60, name: 'Canapé' });
    const found = messages(plan([bedroom()], [table, chest, sofa]));
    expect(found).toContain('Table et Coffre se chevauchent');
    expect(found).toContain('Canapé dépasse des murs de la pièce');
  });

  it('reports a door that hits something', () => {
    // The door is at the bottom right: 260 to 340 from the left.
    const chest = makeItem('box', {
      x: 300,
      y: 300,
      width: 40,
      depth: 40,
      name: 'Coffre',
    });
    expect(messages(plan([bedroom()], [chest]))).toContain(
      'La porte vers l’extérieur heurte Coffre',
    );
  });

  it('treats a turned room like a straight one', () => {
    // The same bedroom, by a quarter turn: same furniture, same score.
    const bed = makeItem('bed160', { x: 105, y: 150, rotation: 270 });
    const straight = plan([bedroom()], [bed]);
    const turned = plan(
      [
        {
          ...straight.rooms[0]!,
          id: 'turned',
          points: straight.rooms[0]!.points.map(({ x, y }) => ({
            x: -y,
            y: x,
          })),
        },
      ],
      [{ ...bed, x: -bed.y, y: bed.x, rotation: 0 }],
    );
    const first = analyzePlan(straight);
    const second = analyzePlan({ ...turned, north: 90 });
    expect(second.scores).toEqual(first.scores);
  });
});

describe('walls', () => {
  it('sees a shared opening from both rooms', () => {
    const doc = samplePlan();
    const { byRoom, openings } = structureOf(doc);
    const [living, , hall] = doc.rooms as [Room, Room, Room];
    const door = openings.find(({ owner }) => owner === living && !!owner)!;
    expect(door.outside).toBe(true);
    const toLiving = byRoom
      .get(living.id)!
      .find(({ owner }) => owner.id === hall.id)!;
    expect(toLiving.outside).toBe(false);
    // Into the living room, away from the hall.
    expect(toLiving.n.x).toBe(-toLiving.ownerN.x);
  });
});

describe('placement', () => {
  it('pushes furniture back inside, out of a notch too', () => {
    const room: Room = {
      ...bedroom(),
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 200 },
        { x: 300, y: 200 },
        { x: 300, y: 300 },
        { x: 0, y: 300 },
      ],
    };
    const shape = shapeOf(room);
    for (const [x, y] of [
      [-50, -50],
      [390, 100],
      [280, 180],
      [290, 290],
    ] as const) {
      const item = clampInside(
        makeItem('box', { x, y, width: 80, depth: 60 }),
        shape,
      );
      for (const corner of itemCorners(item)) {
        expect(shape.contains(corner.x, corner.y, 0.1)).toBe(true);
      }
    }
  });

  it('puts chairs around the table one after the other', () => {
    const room = rectangle('Salon', 'sejour', 0, 0, 500, 400);
    let doc = plan([room], [makeItem('dtable4', { x: 250, y: 200 })]);
    for (let k = 0; k < 4; k++) {
      const chair = placeNewItem(doc, room, 'chair', {}, seeded());
      doc = { ...doc, items: [...doc.items, chair] };
    }
    const spots = doc.items.slice(1).map(({ x, y }) => `${x},${y}`);
    expect(new Set(spots).size).toBe(4);
  });

  it('puts a sofa flush with a wall, even a slanted one', () => {
    const room: Room = {
      ...bedroom(),
      points: [
        { x: 0, y: 0 },
        { x: 400, y: 100 },
        { x: 400, y: 500 },
        { x: 0, y: 500 },
      ],
    };
    const sofa = makeItem('sofa3', { x: 200, y: 300 });
    expect(snapItem(sofa, { x: 200, y: 463 }, room).y).toBe(455);
    const place = snapItem(sofa, { x: 200, y: 100 }, room);
    expect(place.rotation).toBeCloseTo(14, 0);
  });

  it('lines up a room with the one next to it', () => {
    const a = rectangle('Salon', 'sejour', 0, 0, 400, 300);
    const b = rectangle('Chambre', 'chambre', 500, 20, 300, 300);
    const { value } = snapRoomMove(plan([a, b]), b, { x: -93, y: -12 }, 20);
    expect(value).toEqual({ x: -100, y: -20 });
  });
});

describe('optimiser', () => {
  it('finds a better layout and leaves fixed items alone', () => {
    const room = bedroom();
    const doc = plan(
      [room],
      [
        makeItem('bed160', { x: 180, y: 170, rotation: 45 }),
        makeItem('night', { x: 60, y: 60 }),
        makeItem('wardrobe', { x: 180, y: 300, rotation: 0 }),
        makeItem('box', {
          x: 30,
          y: 30,
          width: 40,
          depth: 40,
          fixed: true,
        }),
      ],
    );
    const { current, proposals } = optimizeRoom(doc, room.id, {
      random: seeded(7),
    });
    expect(proposals.length).toBeGreaterThan(0);
    expect(proposals[0]!.score).toBeGreaterThan(current);
    const fixed = doc.items[3]!;
    for (const { places } of proposals) {
      expect(places[fixed.id]).toEqual({ x: 30, y: 30, rotation: 0 });
    }
  });
});
