import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  type BufferGeometry,
} from 'three';

import { traitsOf } from '../model/catalog';
import type { Item } from '../model/types';

type Finish = 'matt' | 'glass' | 'metal' | 'lit';

const materials = new Map<string, MeshStandardMaterial>();

/** Materials are shared: a plan only has a few dozen. */
export const materialOf = (
  color: string,
  finish: Finish = 'matt',
): MeshStandardMaterial => {
  const key = color + finish;
  let material = materials.get(key);
  if (!material) {
    material = new MeshStandardMaterial({
      color,
      roughness: { matt: 0.78, glass: 0.1, metal: 0.2, lit: 0.78 }[finish],
      metalness: finish === 'metal' ? 0.55 : 0,
      ...(finish === 'glass' && { transparent: true, opacity: 0.28 }),
      ...(finish === 'lit' && { emissive: color, emissiveIntensity: 0.55 }),
    });
    materials.set(key, material);
  }
  return material;
};

const shade = (color: string, by: number): string =>
  `#${new Color(color).offsetHSL(0, 0, by).getHexString()}`;

/** The same books on a shelf at every drawing. */
const seeded = (text: string) => {
  let state = 2166136261;
  for (const letter of text) {
    state = Math.imul(state ^ letter.charCodeAt(0), 16777619);
  }
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
};

const BOOKS = [
  '#7b3b2f',
  '#2f4f6b',
  '#c69c48',
  '#3d5c44',
  '#8a8579',
  '#b5523b',
  '#1f2a36',
];
const SIDES = [-1, 1] as const;

/** An item in centimetres, standing on y = 0, its back towards -z. */
export const furniture3D = (item: Item): Group => {
  const group = new Group();
  const { width: w, depth: d, color } = item;
  const h = Math.max(1, item.height);
  const { symbol, round, hung } = traitsOf(item);

  const put = (
    geometry: BufferGeometry,
    x: number,
    y: number,
    z: number,
    tint: string,
    finish?: Finish,
  ) => {
    const mesh = new Mesh(geometry, materialOf(tint, finish));
    mesh.position.set(x, y, z);
    mesh.castShadow = finish !== 'glass';
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const box = (
    width: number,
    height: number,
    depth: number,
    x: number,
    y: number,
    z: number,
    tint = color,
    finish?: Finish,
  ) =>
    put(
      new BoxGeometry(
        Math.max(0.5, width),
        Math.max(0.5, height),
        Math.max(0.5, depth),
      ),
      x,
      y,
      z,
      tint,
      finish,
    );
  const tube = (
    top: number,
    bottom: number,
    height: number,
    x: number,
    y: number,
    z: number,
    tint = color,
    finish?: Finish,
  ) =>
    put(new CylinderGeometry(top, bottom, height, 24), x, y, z, tint, finish);
  const ball = (r: number, x: number, y: number, z: number, tint: string) =>
    put(new SphereGeometry(r, 16, 12), x, y, z, tint);
  const legs = (
    width: number,
    depth: number,
    height: number,
    size: number,
    tint: string,
  ) => {
    for (const a of SIDES) {
      for (const b of SIDES) {
        box(
          size,
          height,
          size,
          a * (width / 2 - size / 2 - 2),
          height / 2,
          b * (depth / 2 - size / 2 - 2),
          tint,
        );
      }
    }
  };

  switch (symbol) {
    case 'bed': {
      const frame = shade(color, -0.22);
      box(w, 28, d - 8, 0, 14, 4, frame);
      box(w - 6, 20, d - 16, 0, 38, 6, '#f3f1ec');
      box(w, 95, 8, 0, 47.5, -d / 2 + 4, frame);
      box(w - 2, 8, d * 0.6, 0, 49, d / 2 - d * 0.3 - 6);
      const count = w >= 120 ? 2 : 1;
      const pillow = (w - 20 - (count - 1) * 8) / count;
      for (let k = 0; k < count; k++) {
        const x = -w / 2 + 10 + pillow / 2 + k * (pillow + 8);
        box(pillow, 12, 36, x, 54, -d / 2 + 32, '#ffffff');
      }
      break;
    }
    case 'sofa':
    case 'arm': {
      const arm = symbol === 'arm' ? 14 : 18;
      const cushion = shade(color, 0.05);
      box(w, 40, d, 0, 20, 0, shade(color, -0.08));
      box(w - 2 * arm, h - 40, 18, 0, 40 + (h - 40) / 2, -d / 2 + 9);
      for (const side of SIDES)
        box(arm, 62, d, side * (w / 2 - arm / 2), 31, 0);
      const seats =
        symbol === 'arm' ? 1 : Math.max(1, Math.round((w - 36) / 65));
      const seat = (w - 2 * arm) / seats;
      for (let k = 0; k < seats; k++) {
        const x = -w / 2 + arm + seat * (k + 0.5);
        box(seat - 3, 12, d - 28, x, 46, 6, cushion);
        box(seat - 4, 34, 12, x, 64, -d / 2 + 24, cushion);
      }
      break;
    }
    case 'sofaL': {
      const base = shade(color, -0.08);
      const cushion = shade(color, 0.05);
      box(w, 40, 90, 0, 20, -d / 2 + 45, base);
      box(90, 40, d - 90, w / 2 - 45, 20, 45, base);
      box(w, h - 40, 18, 0, 40 + (h - 40) / 2, -d / 2 + 9);
      box(18, 62, 90, -w / 2 + 9, 31, -d / 2 + 45);
      box(w - 110, 12, 62, -45, 46, -d / 2 + 52, cushion);
      box(84, 12, d - 26, w / 2 - 45, 46, 8, cushion);
      break;
    }
    case 'table': {
      if (round) {
        const foot = shade(color, -0.2);
        tube(w / 2, w / 2, 4, 0, h - 2, 0);
        tube(6, 6, h - 4, 0, (h - 4) / 2, 0, foot);
        tube(26, 26, 3, 0, 1.5, 0, foot);
      } else {
        box(w, 4, d, 0, h - 2, 0);
        legs(w, d, h - 4, 6, shade(color, -0.15));
      }
      break;
    }
    case 'coffee':
      box(w, 6, d, 0, h - 3, 0);
      box(w - 12, 3, d - 12, 0, 12, 0);
      legs(w, d, h - 6, 5, shade(color, -0.15));
      break;
    case 'chair':
      box(w - 4, 5, d - 8, 0, 46, 2);
      legs(w - 6, d - 10, 44, 3, shade(color, -0.15));
      box(w - 4, h - 48, 4, 0, 48 + (h - 48) / 2, -d / 2 + 4);
      break;
    case 'dchair':
      tube(28, 28, 3, 0, 4, 0, '#222222');
      tube(3, 3, 40, 0, 24, 0, '#555555');
      box(50, 8, 48, 0, 48, 4);
      box(46, 48, 6, 0, 80, -d / 2 + 8);
      break;
    case 'desk':
      box(w, 4, d, 0, h - 2, 0);
      legs(w, d, h - 4, 5, '#444444');
      box(56, 33, 3, 0, h + 28, -d / 2 + 14, '#151515');
      box(6, 22, 6, 0, h + 11, -d / 2 + 14, '#333333');
      box(42, 2, 14, 0, h + 1, 4, '#dddddd');
      break;
    case 'wardrobe':
      box(w, h, d, 0, h / 2, 0);
      box(1.5, h - 10, 1, 0, h / 2, d / 2 + 0.5, shade(color, -0.3));
      for (const side of SIDES) {
        box(2, 26, 2, side * 5, h / 2, d / 2 + 1.5, '#777777');
      }
      break;
    case 'shelf': {
      box(2, h, d, -w / 2 + 1, h / 2, 0);
      box(2, h, d, w / 2 - 1, h / 2, 0);
      box(w, 1, d, 0, h - 0.5, 0);
      box(w, 1, d, 0, 0.5, 0);
      box(w, h, 1, 0, h / 2, -d / 2 + 0.5, shade(color, -0.1));
      const count = Math.max(2, Math.round(h / 36));
      const random = seeded(item.id);
      for (let k = 0; k < count; k++) {
        const y = (k * h) / count;
        box(w - 4, 2, d - 2, 0, y + 1, 1);
        if (k === count - 1 && h > 150) continue;
        for (let x = -w / 2 + 4; x < w / 2 - 8;) {
          const thick = 3 + random() * 4;
          const tall = Math.min(h / count - 6, 18 + random() * 12);
          if (random() < 0.15) {
            x += thick * 2;
            continue;
          }
          const book = BOOKS[Math.floor(random() * BOOKS.length)];
          box(thick, tall, d * 0.7, x + thick / 2, y + 2 + tall / 2, 0, book);
          x += thick + 0.4;
        }
      }
      break;
    }
    case 'drawers': {
      box(w, h - 10, d, 0, (h - 10) / 2 + 10, 0);
      legs(w, d, 10, 4, '#333333');
      const count = Math.max(1, Math.round((h - 10) / 26));
      for (let k = 1; k < count; k++) {
        const y = 10 + ((h - 10) * k) / count;
        box(w - 6, 1, 1, 0, y, d / 2 + 0.5, shade(color, -0.3));
      }
      break;
    }
    case 'tv':
      box(w, 40, d, 0, 20, 0);
      box(Math.min(w - 20, 123), 71, 4, 0, 82, -d / 2 + 12, '#0d0d0d');
      box(22, 6, 15, 0, 43, -d / 2 + 12, '#222222');
      break;
    case 'night':
      box(w, h, d, 0, h / 2, 0);
      tube(5, 7, 4, 0, h + 2, 0, '#cccccc');
      tube(1, 1, 22, 0, h + 15, 0, '#999999');
      tube(9, 13, 16, 0, h + 32, 0, '#f3e5c0', 'lit');
      break;
    case 'lamp':
      tube(16, 16, 3, 0, 1.5, 0, '#333333');
      tube(1.5, 1.5, h - 28, 0, (h - 28) / 2, 0, '#444444');
      tube(16, 22, 28, 0, h - 14, 0, color, 'lit');
      break;
    case 'plant':
      tube(w * 0.3, w * 0.24, 36, 0, 18, 0, '#b8653d');
      ball(w * 0.42, 0, h * 0.58, 0, '#3f7a35');
      ball(w * 0.34, w * 0.16, h * 0.82, -w * 0.1, '#4d8a3f');
      ball(w * 0.3, -w * 0.16, h * 0.74, w * 0.12, '#356b2d');
      break;
    case 'rug':
      box(w, 1, d, 0, 0.5, 0);
      break;
    case 'mirror':
      box(w, h, Math.max(2, d), 0, 40 + h / 2, 0, '#cfe3ea', 'metal');
      break;
    case 'bench':
      box(w, 8, d, 0, 45, 0);
      legs(w, d, 41, 4, shade(color, -0.2));
      if (h > 100) {
        box(w, h - 55, 3, 0, 55 + (h - 55) / 2, -d / 2 + 1.5);
        for (let x = -w / 2 + 12; x < w / 2; x += 22) {
          box(2, 2, 8, x, h - 25, -d / 2 + 6, '#333333');
        }
      }
      break;
    case 'fridge':
      box(w, h, d, 0, h / 2, 0);
      box(w - 2, 1, 1, 0, h * 0.62, d / 2 + 0.5, '#999999');
      box(2, 30, 3, w / 2 - 6, h * 0.78, d / 2 + 2, '#aaaaaa');
      break;
    case 'stove':
      box(w, h - 3, d, 0, (h - 3) / 2, 0);
      box(w - 2, 3, d - 2, 0, h - 1.5, 0, '#1c1c1c');
      for (const a of SIDES) {
        for (const b of SIDES) {
          tube(7, 7, 1, a * 14, h + 0.5, b * 14, '#444444');
        }
      }
      box(w - 16, 26, 1, 0, 42, d / 2 + 0.5, '#222222');
      break;
    case 'sinkK':
    case 'counter':
      box(w, h - 4, d - 2, 0, (h - 4) / 2, 1);
      box(w + 1, 4, d + 2, 0, h - 2, 0, '#cdb79a');
      for (let x = -w / 2 + 60; x < w / 2 - 5; x += 60) {
        box(1, h - 12, 1, x, (h - 4) / 2, d / 2, shade(color, -0.2));
      }
      if (symbol === 'sinkK') {
        box(50, 2, 38, 0, h + 0.2, 2, '#8c8c8c');
        tube(1.5, 1.5, 25, 0, h + 12, -d / 2 + 8, '#aaaaaa');
      }
      break;
    case 'cushion':
      box(w - 6, h - 2, d - 6, 0, (h - 2) / 2, 0);
      box(w - 12, 2, d - 12, 0, h - 1, 0, shade(color, 0.08));
      break;
    case 'radiator':
      if (hung) {
        for (const side of SIDES) {
          box(3, h, 3, side * (w / 2 - 1.5), 40 + h / 2, 0);
        }
        for (let y = 44; y < 40 + h; y += 9) box(w, 2, 2, 0, y, 0);
      } else {
        const height = h - 14;
        const y = 14 + height / 2;
        const count = Math.max(2, Math.round(w / 6));
        box(w, height, d * 0.5, 0, y, 0);
        for (let k = 0; k < count; k++) {
          const x = -w / 2 + (w * (k + 0.5)) / count;
          box(1.2, height, d * 0.5 + 1, x, y, 0, shade(color, -0.12));
        }
      }
      break;
    case 'dw':
      box(w, h, d, 0, h / 2, 0);
      box(w - 4, 2, 2, 0, h - 10, d / 2 + 1, '#999999');
      box(w, 8, 1, 0, 4, d / 2 + 0.5, shade(color, -0.3));
      break;
    case 'corner': {
      const triangle = new Shape()
        .moveTo(-w / 2, -d / 2)
        .lineTo(w / 2, -d / 2)
        .lineTo(-w / 2, d / 2);
      const prism = new ExtrudeGeometry(triangle, {
        depth: h,
        bevelEnabled: false,
      });
      put(prism, 0, h, 0, color).rotation.x = Math.PI / 2;
      for (let k = 1; k < 3; k++) {
        const y = (h * k) / 3;
        box(w * 0.55, 1, d * 0.3, -w * 0.18, y, -d * 0.18, shade(color, -0.15));
      }
      break;
    }
    case 'printer': {
      const frame = shade(color, -0.2);
      for (const a of SIDES) {
        for (const b of SIDES) {
          box(3, h, 3, a * (w / 2 - 1.5), h / 2, b * (d / 2 - 1.5), frame);
        }
      }
      box(w, 3, d, 0, 1.5, 0, frame);
      box(w, 3, d, 0, h - 1.5, 0, frame);
      box(w - 10, 1, d - 10, 0, h * 0.35, 0, '#777777');
      box(8, 8, 8, 0, h * 0.6, 0, '#d36b3a');
      break;
    }
    case 'washer':
      box(w, h, d, 0, h / 2, 0);
      tube(18, 18, 2, 0, h * 0.45, d / 2 + 1, '#bbbbbb').rotation.x =
        Math.PI / 2;
      tube(13, 13, 2.5, 0, h * 0.45, d / 2 + 1.4, '#9fb6c0').rotation.x =
        Math.PI / 2;
      break;
    case 'bath':
      box(w, h, d, 0, h / 2, 0, '#f7f7f7');
      box(w - 14, 2, d - 14, 0, h - 0.5, 0, '#cfe1e8');
      break;
    case 'shower':
      box(w, 6, d, 0, 3, 0, '#f2f2f2');
      box(w, 190, 1.5, 0, 101, d / 2, '#cfe8f0', 'glass');
      box(1.5, 190, d, w / 2, 101, 0, '#cfe8f0', 'glass');
      tube(8, 8, 2, -w / 2 + 15, 195, -d / 2 + 15, '#aaaaaa');
      break;
    case 'basin':
      box(w, 55, d - 4, 0, 32, -2, '#cdb79a');
      box(w, 15, d, 0, h - 7.5, 0, '#f7f7f7');
      tube(1.5, 1.5, 18, 0, h + 9, -d / 2 + 6, '#aaaaaa');
      break;
    case 'wc':
      box(w - 2, 38, 16, 0, 60, -d / 2 + 8, '#f7f7f7');
      tube(w / 2 - 1, w / 2 - 6, 40, 0, 20, 4, '#f7f7f7');
      tube(w / 2, w / 2, 3, 0, 41, 4, '#ffffff');
      break;
    default:
      box(w, h, d, 0, h / 2, 0);
  }
  return group;
};
