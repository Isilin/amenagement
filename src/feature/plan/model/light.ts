import { traitsOf } from './catalog';
import { dot, isOnItem, shapeOf } from './geometry';
import type { Item, Point, Room } from './types';
import { sillOf, topOf, type RoomOpening } from './walls';

const CELL = 20;

export interface LightMap {
  readonly columns: number;
  readonly rows: number;
  readonly cell: number;
  /** Light of each cell, -1 outside the room. */
  readonly values: Float32Array;
  /** Whether each cell is floor one can stand on. */
  readonly free: Uint8Array;
}

/** Daylight from the windows and light of the lamps over the floor. */
export const lightMap = (
  room: Room,
  items: ReadonlyArray<Item>,
  windows: ReadonlyArray<RoomOpening>,
): LightMap => {
  const shape = shapeOf(room);
  const { x0, y0, x1, y1 } = shape.box;
  const columns = Math.max(1, Math.ceil((x1 - x0) / CELL));
  const rows = Math.max(1, Math.ceil((y1 - y0) / CELL));
  const values = new Float32Array(columns * rows);
  const free = new Uint8Array(columns * rows);
  const solid = items.filter((item) => !traitsOf(item).flat);
  const tall = solid.filter((item) => item.height >= 110);
  const lamps = items.filter((item) => traitsOf(item).light);

  const sources: Array<Point & { n: Point; power: number }> = [];
  for (const window of windows) {
    if (!window.outside) continue;
    const { opening, length, p0, u, n } = window;
    const power = (length * (topOf(opening) - sillOf(opening))) / 1e4 / 3;
    for (let i = 0; i < 3; i++) {
      const along = (length * (i + 0.5)) / 3;
      sources.push({ x: p0.x + u.x * along, y: p0.y + u.y * along, n, power });
    }
  }

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const cell = row * columns + column;
      const x = x0 + (column + 0.5) * CELL;
      const y = y0 + (row + 0.5) * CELL;
      if (!shape.contains(x, y)) {
        values[cell] = -1;
        continue;
      }
      let light = 0;
      for (const source of sources) {
        const d = { x: x - source.x, y: y - source.y };
        const distance = Math.hypot(d.x, d.y) || 1;
        const cosine = dot(d, source.n) / distance;
        if (cosine <= 0) continue;
        let flux = (source.power * cosine) / (1 + (distance / 100) ** 2);
        const steps = Math.ceil(distance / 20);
        for (let k = 1; k < steps && tall.length > 0; k++) {
          const px = x - (d.x * k) / steps;
          const py = y - (d.y * k) / steps;
          if (tall.some((item) => isOnItem(item, px, py))) {
            flux *= 0.25;
            break;
          }
        }
        light += flux;
      }
      for (const lamp of lamps) {
        const distance = Math.hypot(x - lamp.x, y - lamp.y);
        light += 0.5 / (1 + (distance / 130) ** 2);
      }
      values[cell] = light;
      free[cell] = solid.some((item) => isOnItem(item, x, y)) ? 0 : 1;
    }
  }
  return { columns, rows, cell: CELL, values, free };
};
