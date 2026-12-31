import type { LightMap } from '../model/light';
import type { Point } from '../model/types';

export const round = (value: number) => Math.round(value * 10) / 10;

export const pathOf = (points: ReadonlyArray<Point>, closed = true): string =>
  points.length === 0
    ? ''
    : `M${points.map(({ x, y }) => `${round(x)} ${round(y)}`).join('L')}${closed ? 'Z' : ''}`;

export const placeOf = (item: Point & { readonly rotation: number }): string =>
  `translate(${round(item.x)} ${round(item.y)}) rotate(${round(item.rotation)})`;

export const shorten = (text: string, length: number): string =>
  text.length > length ? `${text.slice(0, Math.max(1, length - 1))}…` : text;

/** Angle of a text along a direction, never upside down. */
export const readableAngle = ({ x, y }: Point): number => {
  const degrees = (Math.atan2(y, x) * 180) / Math.PI;
  if (degrees > 90.01) return degrees - 180;
  return degrees <= -89.99 ? degrees + 180 : degrees;
};

const images = new WeakMap<LightMap, string>();

/** The light map as a picture: blue where it is dark, yellow in the sun. */
export const lightImage = (map: LightMap): string => {
  const known = images.get(map);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = map.columns;
  canvas.height = map.rows;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const image = context.createImageData(map.columns, map.rows);
  map.values.forEach((value, i) => {
    if (value < 0) return;
    const strength = Math.min(1, (value - 0.1) / 0.6);
    image.data.set(
      value < 0.1
        ? [40, 60, 130, Math.round(90 * (1 - value / 0.1) + 30)]
        : [
            255,
            Math.round(225 - 30 * strength),
            0,
            Math.round(40 + 150 * strength),
          ],
      i * 4,
    );
  });
  context.putImageData(image, 0, 0);
  const url = canvas.toDataURL();
  images.set(map, url);
  return url;
};

/* What a pointer can grab on the plan, as a data attribute. */

export type Hit =
  | { readonly kind: 'item' | 'rotate' | 'floor' | 'room'; readonly id: string }
  | {
      readonly kind: 'corner' | 'middle' | 'wall' | 'length';
      readonly id: string;
      readonly index: number;
    }
  | { readonly kind: 'opening'; readonly id: string; readonly opening: string };

export const hitOf = (hit: Hit): { readonly 'data-hit': string } => ({
  'data-hit': JSON.stringify(hit),
});

export const readHit = (target: EventTarget | null): Hit | null => {
  if (!(target instanceof Element)) return null;
  const text = target.closest('[data-hit]')?.getAttribute('data-hit');
  return text ? (JSON.parse(text) as Hit) : null;
};
