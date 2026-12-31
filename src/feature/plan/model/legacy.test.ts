import { describe, expect, it } from 'vite-plus/test';

import { shapeOf } from './geometry';
import { readPlanFile } from './legacy';
import { samplePlan } from './samples';

const former = {
  v: 1,
  north: 225,
  ceil: 260,
  rooms: [
    {
      id: 'a',
      name: 'Salon',
      type: 'sejour',
      x: 0,
      y: 0,
      w: 500,
      h: 400,
      cut: { e: 'n', a: 0, b: 50 },
      notch: { c: 'se', w: 100, h: 80 },
      op: [
        { id: '1', k: 'win', wall: 'w', o: 30, w: 120, sill: 90, oh: 125 },
        { id: '2', k: 'door', wall: 's', o: 40, w: 80, hinge: 'a', inw: false },
        { id: '3', k: 'baie', wall: 'e', o: 10, w: 180, hinge: 'b', inw: true },
      ],
    },
  ],
  items: [
    {
      id: 'x',
      t: 'sofa3',
      name: 'Canapé',
      x: 200,
      y: 200,
      w: 210,
      d: 90,
      h: 85,
      rot: -90,
      col: '#112233',
      fix: true,
    },
  ],
};

describe('plans of the former version', () => {
  const doc = readPlanFile(JSON.stringify(former))!;
  const room = doc.rooms[0]!;

  it('turns a rectangle with a slanted wall and a notch into corners', () => {
    expect(room.points.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [500, 50],
      [500, 320],
      [400, 320],
      [400, 400],
      [0, 400],
    ]);
    expect(shapeOf(room).area).toBe(500 * 400 - (500 * 50) / 2 - 100 * 80);
  });

  it('counts openings from the first corner, clockwise', () => {
    expect(room.openings).toEqual([
      // From the top before, from the bottom now: 400 - 30 - 120.
      expect.objectContaining({
        kind: 'window',
        edge: 5,
        offset: 250,
        hinge: 'end',
        sill: 90,
        height: 125,
      }),
      expect.objectContaining({
        kind: 'door',
        edge: 4,
        offset: 280,
        hinge: 'end',
        inward: false,
      }),
      expect.objectContaining({
        kind: 'french',
        edge: 1,
        offset: 10,
        hinge: 'end',
      }),
    ]);
  });

  it('keeps the furniture and the settings', () => {
    expect(doc).toMatchObject({ version: 2, north: 225, ceiling: 260 });
    expect(doc.items[0]).toMatchObject({
      type: 'sofa3',
      rotation: 270,
      color: '#112233',
      fixed: true,
    });
  });
});

describe('plan files', () => {
  it('reads back an exported plan', () => {
    const plan = samplePlan();
    expect(readPlanFile(JSON.stringify(plan))).toEqual(plan);
  });

  it('refuses anything else', () => {
    for (const text of ['', '{', 'null', '[]', '{"rooms":[],"items":[]}']) {
      expect(readPlanFile(text)).toBeNull();
    }
  });
});
