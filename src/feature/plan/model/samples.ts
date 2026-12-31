import { makeItem } from './catalog';
import { placeInSlot } from './relations';
import type { Item, Opening, PlanDocument, Room, RoomType } from './types';
import { uid } from './types';

type NewOpening = Pick<Opening, 'kind' | 'edge' | 'offset' | 'width'> &
  Partial<Opening>;

/** A rectangular room: its walls are, in order, top, right, bottom, left. */
export const rectangle = (
  name: string,
  type: RoomType,
  x: number,
  y: number,
  width: number,
  height: number,
  openings: ReadonlyArray<NewOpening> = [],
): Room => ({
  id: uid(),
  name,
  type,
  points: [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ],
  openings: openings.map((opening) => ({
    id: uid(),
    hinge: 'start',
    inward: true,
    ...opening,
  })),
});

/** One room with a door and a window, to start drawing from. */
export const starterPlan = (): PlanDocument => ({
  version: 2,
  north: 0,
  ceiling: 250,
  rooms: [
    rectangle('Séjour', 'sejour', 0, 0, 450, 380, [
      { kind: 'window', edge: 0, offset: 165, width: 120 },
      { kind: 'door', edge: 2, offset: 40, width: 80 },
    ]),
  ],
  items: [],
});

/** A furnished flat, to discover the application. */
export const samplePlan = (): PlanDocument => {
  const items: Array<Item> = [];
  const put = (
    type: string,
    x: number,
    y: number,
    rotation: number,
    more: Partial<Item> = {},
  ): Item => {
    const item = makeItem(type, { x, y, rotation, ...more });
    items.push(item);
    return item;
  };
  const attach = (type: string, parent: Item, slot: number) => {
    const child = makeItem(type);
    items.push({ ...child, ...placeInSlot(child, parent, slot) });
  };

  const sofa = put('sofa3', 125, 170, 0);
  attach('coffee', sofa, 0);
  attach('rug', sofa, 0);
  put('tv', 125, 419, 180);
  put('arm', 280, 300, 90);
  put('lamp', 455, 175, 0);
  put('shelf', 16, 60, 270);
  put('plant', 455, 245, 0);
  const table = put('dtable4', 360, 110, 0);
  for (let slot = 0; slot < 4; slot++) attach('chair', table, slot);
  const bed = put('bed160', 105, 610, 270);
  attach('night', bed, 0);
  attach('night', bed, 1);
  put('wardrobe', 330, 650, 90);
  put('mirror', 358, 540, 90);
  const desk = put('desk', 680, 750, 180);
  attach('dchair', desk, 0);
  put('shelf', 576, 520, 270);
  put('counter', 540, 30, 0);
  put('sinkK', 660, 30, 0);
  put('stove', 750, 30, 0);
  put('fridge', 767, 195, 90);
  put('bench', 540, 278, 0);
  put('shoes', 755, 425, 180);
  put('bath', 397, 690, 270);
  put('basin', 537, 580, 90);
  put('wc', 527, 700, 90);
  put('washer', 400, 470, 0);

  return {
    version: 2,
    north: 180,
    ceiling: 250,
    rooms: [
      rectangle('Séjour', 'sejour', 0, 0, 480, 440, [
        { kind: 'french', edge: 0, offset: 70, width: 180 },
        { kind: 'window', edge: 3, offset: 170, width: 120 },
        { kind: 'door', edge: 2, offset: 150, width: 80, inward: false },
      ]),
      rectangle('Cuisine', 'cuisine', 480, 0, 320, 260, [
        { kind: 'window', edge: 0, offset: 110, width: 100 },
      ]),
      rectangle('Entrée', 'entree', 480, 260, 320, 180, [
        { kind: 'door', edge: 1, offset: 45, width: 90 },
        { kind: 'door', edge: 3, offset: 45, width: 90, inward: false },
        { kind: 'passage', edge: 0, offset: 120, width: 90 },
        {
          kind: 'door',
          edge: 2,
          offset: 248,
          width: 70,
          hinge: 'end',
          inward: false,
        },
        { kind: 'door', edge: 2, offset: 90, width: 80, inward: false },
      ]),
      rectangle('Chambre', 'chambre', 0, 440, 360, 340, [
        { kind: 'window', edge: 2, offset: 120, width: 120 },
      ]),
      rectangle('Salle de bain', 'sdb', 360, 440, 200, 340, [
        {
          kind: 'window',
          edge: 2,
          offset: 70,
          width: 60,
          sill: 140,
          height: 70,
        },
      ]),
      rectangle('Bureau', 'bureau', 560, 440, 240, 340, [
        { kind: 'window', edge: 1, offset: 120, width: 110 },
      ]),
    ],
    items,
  };
};
