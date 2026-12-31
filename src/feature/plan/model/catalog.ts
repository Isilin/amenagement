import type { Item, OpeningKind, RoomType } from './types';
import { uid } from './types';

export type Role =
  | 'sofa'
  | 'arm'
  | 'tv'
  | 'dtable'
  | 'bed'
  | 'desk'
  | 'fridge'
  | 'sink'
  | 'stove';

/** How one uses a piece of furniture: where to stand to reach it. */
export type Access = 'bed' | 'table' | 'sofa' | 'desk' | 'front';

export interface Traits {
  /** Back to a wall: 1 if better, 2 if needed. */
  readonly wall?: 1 | 2;
  /** Clear depth wanted in front, in cm. */
  readonly front?: number;
  /** Clear depth wanted all around, in cm. */
  readonly around?: number;
  readonly role?: Role;
  readonly access?: Access;
  /** Goes with one of these: a chair with its table. */
  readonly parent?: ReadonlyArray<Role>;
  readonly symbol: string;
  readonly round?: boolean;
  readonly light?: boolean;
  /** Lies on the floor and is walked on. */
  readonly flat?: boolean;
  readonly fixed?: boolean;
  readonly corner?: boolean;
  readonly mirror?: boolean;
  /** Hangs on the wall. */
  readonly hung?: boolean;
}

export interface CatalogEntry extends Traits {
  readonly type: string;
  readonly name: string;
  readonly category: string;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly color: string;
}

type Row = readonly [
  type: string,
  name: string,
  category: string,
  width: number,
  depth: number,
  height: number,
  color: string,
  traits: Traits,
];

const ROWS: ReadonlyArray<Row> = [
  [
    'sofa3',
    'Canapé 3 places',
    'Salon',
    210,
    90,
    85,
    '#5f7489',
    { wall: 1, front: 50, role: 'sofa', symbol: 'sofa', access: 'sofa' },
  ],
  [
    'sofa2',
    'Canapé 2 places',
    'Salon',
    160,
    88,
    85,
    '#5f7489',
    { wall: 1, front: 50, role: 'sofa', symbol: 'sofa', access: 'sofa' },
  ],
  [
    'sofaL',
    'Canapé d’angle',
    'Salon',
    250,
    160,
    85,
    '#5f7489',
    { wall: 1, front: 50, role: 'sofa', symbol: 'sofaL', access: 'sofa' },
  ],
  [
    'arm',
    'Fauteuil',
    'Salon',
    80,
    82,
    90,
    '#b0764a',
    { front: 40, role: 'arm', symbol: 'arm', access: 'front' },
  ],
  [
    'coffee',
    'Table basse',
    'Salon',
    110,
    60,
    42,
    '#8a6a4c',
    { parent: ['sofa'], symbol: 'coffee' },
  ],
  [
    'cushion',
    'Coussin de sol',
    'Salon',
    52,
    52,
    10,
    '#b5835a',
    { symbol: 'cushion' },
  ],
  [
    'tv',
    'Meuble TV et écran',
    'Salon',
    160,
    42,
    50,
    '#3b3b3b',
    { wall: 1, front: 60, role: 'tv', symbol: 'tv', access: 'front' },
  ],
  [
    'dtable4',
    'Table 4 personnes',
    'Repas',
    140,
    80,
    75,
    '#a07850',
    { around: 75, role: 'dtable', symbol: 'table', access: 'table' },
  ],
  [
    'dtable6',
    'Table 6 personnes',
    'Repas',
    180,
    90,
    75,
    '#a07850',
    { around: 75, role: 'dtable', symbol: 'table', access: 'table' },
  ],
  [
    'round',
    'Table ronde',
    'Repas',
    110,
    110,
    75,
    '#a07850',
    {
      around: 75,
      round: true,
      role: 'dtable',
      symbol: 'table',
      access: 'table',
    },
  ],
  [
    'chair',
    'Chaise',
    'Repas',
    45,
    50,
    90,
    '#4a4a4a',
    { parent: ['dtable'], symbol: 'chair' },
  ],
  [
    'buffet',
    'Buffet',
    'Repas',
    160,
    45,
    85,
    '#9b7b5b',
    { wall: 2, front: 70, symbol: 'drawers', access: 'front' },
  ],
  [
    'bed160',
    'Lit double 160×200',
    'Chambre',
    160,
    210,
    55,
    '#c9c2b6',
    { wall: 2, role: 'bed', symbol: 'bed', access: 'bed' },
  ],
  [
    'bed140',
    'Lit 140×190',
    'Chambre',
    140,
    200,
    55,
    '#c9c2b6',
    { wall: 2, role: 'bed', symbol: 'bed', access: 'bed' },
  ],
  [
    'bed90',
    'Lit simple 90×190',
    'Chambre',
    90,
    200,
    55,
    '#c9c2b6',
    { wall: 2, role: 'bed', symbol: 'bed', access: 'bed' },
  ],
  [
    'night',
    'Table de chevet',
    'Chambre',
    45,
    40,
    55,
    '#9b7b5b',
    { parent: ['bed'], symbol: 'night', light: true },
  ],
  [
    'dresser',
    'Commode',
    'Chambre',
    100,
    50,
    85,
    '#b39472',
    { wall: 2, front: 80, symbol: 'drawers', access: 'front' },
  ],
  [
    'wardrobe',
    'Armoire',
    'Rangement',
    120,
    60,
    210,
    '#d8cdbd',
    { wall: 2, front: 80, symbol: 'wardrobe', access: 'front' },
  ],
  [
    'shelf',
    'Bibliothèque',
    'Rangement',
    80,
    32,
    200,
    '#c9b08f',
    { wall: 2, front: 60, symbol: 'shelf', access: 'front' },
  ],
  [
    'corner',
    'Meuble d’angle',
    'Rangement',
    34,
    34,
    58,
    '#c9b08f',
    { wall: 2, corner: true, symbol: 'corner' },
  ],
  [
    'shelflow',
    'Étagère basse',
    'Rangement',
    120,
    35,
    80,
    '#c9b08f',
    { wall: 1, front: 50, symbol: 'shelf', access: 'front' },
  ],
  [
    'desk',
    'Bureau',
    'Bureau',
    120,
    60,
    75,
    '#c4a27c',
    { wall: 1, front: 100, role: 'desk', symbol: 'desk', access: 'desk' },
  ],
  [
    'caisson',
    'Desserte à tiroirs',
    'Bureau',
    36,
    45,
    72,
    '#d8d4cc',
    { front: 40, symbol: 'drawers', access: 'front' },
  ],
  [
    'printer',
    'Imprimante 3D',
    'Bureau',
    50,
    50,
    55,
    '#3d3d3d',
    { wall: 1, front: 50, symbol: 'printer', access: 'front' },
  ],
  [
    'dchair',
    'Chaise de bureau',
    'Bureau',
    60,
    60,
    110,
    '#333333',
    { parent: ['desk'], symbol: 'dchair' },
  ],
  [
    'lamp',
    'Lampadaire',
    'Déco et lumière',
    40,
    40,
    170,
    '#efe0b0',
    { symbol: 'lamp', light: true },
  ],
  [
    'plant',
    'Grande plante',
    'Déco et lumière',
    50,
    50,
    130,
    '#4d7a3a',
    { symbol: 'plant' },
  ],
  [
    'rug',
    'Tapis',
    'Déco et lumière',
    240,
    170,
    1,
    '#c8b9a6',
    { flat: true, parent: ['sofa', 'dtable', 'bed'], symbol: 'rug' },
  ],
  [
    'mirror',
    'Miroir',
    'Déco et lumière',
    60,
    4,
    160,
    '#b9d3df',
    { wall: 2, symbol: 'mirror', mirror: true },
  ],
  [
    'bench',
    'Banc et porte-manteau',
    'Entrée',
    100,
    35,
    180,
    '#a98b6b',
    { wall: 2, front: 60, symbol: 'bench', access: 'front' },
  ],
  [
    'console',
    'Console',
    'Entrée',
    100,
    30,
    80,
    '#a98b6b',
    { wall: 1, front: 50, symbol: 'drawers', access: 'front' },
  ],
  [
    'shoes',
    'Meuble à chaussures',
    'Entrée',
    80,
    30,
    100,
    '#d8cdbd',
    { wall: 2, front: 50, symbol: 'drawers', access: 'front' },
  ],
  [
    'fridge',
    'Réfrigérateur',
    'Cuisine',
    60,
    65,
    185,
    '#e4e4e2',
    {
      wall: 2,
      front: 90,
      fixed: true,
      role: 'fridge',
      symbol: 'fridge',
      access: 'front',
    },
  ],
  [
    'sinkK',
    'Évier sur meuble',
    'Cuisine',
    120,
    60,
    90,
    '#e4e4e2',
    {
      wall: 2,
      front: 90,
      fixed: true,
      role: 'sink',
      symbol: 'sinkK',
      access: 'front',
    },
  ],
  [
    'stove',
    'Cuisson',
    'Cuisine',
    60,
    60,
    90,
    '#e4e4e2',
    {
      wall: 2,
      front: 90,
      fixed: true,
      role: 'stove',
      symbol: 'stove',
      access: 'front',
    },
  ],
  [
    'counter',
    'Plan de travail',
    'Cuisine',
    120,
    60,
    90,
    '#e4e4e2',
    { wall: 2, front: 90, fixed: true, symbol: 'counter', access: 'front' },
  ],
  [
    'dw',
    'Lave-vaisselle',
    'Cuisine',
    45,
    60,
    85,
    '#ececea',
    { wall: 2, front: 90, fixed: true, symbol: 'dw', access: 'front' },
  ],
  [
    'washer',
    'Lave-linge',
    'Salle de bain',
    60,
    60,
    85,
    '#f0f0f0',
    { wall: 2, front: 70, fixed: true, symbol: 'washer', access: 'front' },
  ],
  [
    'bath',
    'Baignoire',
    'Salle de bain',
    170,
    75,
    58,
    '#f4f4f4',
    { wall: 2, front: 70, fixed: true, symbol: 'bath', access: 'front' },
  ],
  [
    'shower',
    'Douche',
    'Salle de bain',
    90,
    90,
    200,
    '#dfe9ee',
    { wall: 2, front: 70, fixed: true, symbol: 'shower', access: 'front' },
  ],
  [
    'basin',
    'Lavabo',
    'Salle de bain',
    60,
    45,
    85,
    '#f4f4f4',
    { wall: 2, front: 70, fixed: true, symbol: 'basin', access: 'front' },
  ],
  [
    'wc',
    'WC',
    'Salle de bain',
    40,
    65,
    80,
    '#f4f4f4',
    { wall: 2, front: 60, fixed: true, symbol: 'wc', access: 'front' },
  ],
  [
    'radiator',
    'Radiateur',
    'Chauffage',
    60,
    10,
    60,
    '#eeeeec',
    { wall: 2, front: 30, fixed: true, symbol: 'radiator', access: 'front' },
  ],
  [
    'towel',
    'Sèche-serviettes',
    'Chauffage',
    50,
    10,
    120,
    '#eeeeec',
    {
      wall: 2,
      front: 30,
      fixed: true,
      symbol: 'radiator',
      hung: true,
      access: 'front',
    },
  ],
];

const entry = ([
  type,
  name,
  category,
  width,
  depth,
  height,
  color,
  traits,
]: Row): CatalogEntry => ({
  type,
  name,
  category,
  width,
  depth,
  height,
  color,
  ...traits,
});

/** What the furniture panel offers. */
export const CATALOG: ReadonlyArray<CatalogEntry> = ROWS.map(entry);

const CUSTOM = entry([
  'box',
  'Meuble sur mesure',
  'Autre',
  80,
  50,
  80,
  '#a9a39a',
  { symbol: 'box', front: 40, access: 'front' },
]);

const BUILT_IN: ReadonlyArray<CatalogEntry> = [
  entry([
    'gaine',
    'Gaine technique',
    'Gros œuvre',
    40,
    40,
    250,
    '#8d877d',
    { symbol: 'gaine', fixed: true },
  ]),
  entry([
    'ledge',
    'Plage carrelée',
    'Gros œuvre',
    40,
    60,
    58,
    '#e9e6df',
    { symbol: 'ledge', fixed: true },
  ]),
];

export const FULL_CATALOG = [...CATALOG, ...BUILT_IN];

const BY_TYPE = new Map(
  [...FULL_CATALOG, CUSTOM].map((item) => [item.type, item]),
);

/** The catalogue entry of an item; an unknown type is a plain box. */
export const traitsOf = (item: { readonly type: string }): CatalogEntry =>
  BY_TYPE.get(item.type) ?? CUSTOM;

export const makeItem = (type: string, place: Partial<Item> = {}): Item => {
  const from = traitsOf({ type });
  return {
    id: uid(),
    type,
    name: from.name,
    x: 0,
    y: 0,
    width: from.width,
    depth: from.depth,
    height: from.height,
    rotation: 0,
    color: from.color,
    fixed: from.fixed ?? false,
    ...place,
  };
};

export const ROOM_TYPES: Readonly<Record<RoomType, string>> = {
  sejour: 'Séjour',
  chambre: 'Chambre',
  cuisine: 'Cuisine',
  sdb: 'Salle de bain',
  wc: 'WC',
  bureau: 'Bureau',
  entree: 'Entrée',
  couloir: 'Couloir',
  dressing: 'Dressing',
  loggia: 'Loggia ou balcon',
  autre: 'Autre',
};

export const OPENING_KINDS: Readonly<Record<OpeningKind, string>> = {
  door: 'Porte',
  window: 'Fenêtre',
  french: 'Porte-fenêtre',
  passage: 'Passage',
};
