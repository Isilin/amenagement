import { traitsOf } from '../model/catalog';
import {
  at,
  distanceToWall,
  dot,
  itemDirection,
  minus,
  roomAt,
  shapeOf,
  toPlan,
  type Edge,
} from '../model/geometry';
import type { Item, PlanDocument, Room, Selection } from '../model/types';
import type { RoomOpening } from '../model/walls';
import { hitOf, placeOf, round } from './drawing';
import styles from './Drawing.module.css';
import { Measure } from './PlanDrawing';

const centimetres = (value: number) =>
  round(value).toLocaleString('fr-FR', { useGrouping: false });

/** The frame of an item, its handle to turn it and its distances. */
export const ItemOverlay = ({
  doc,
  item,
  scale,
  measures,
}: {
  readonly doc: PlanDocument;
  readonly item: Item;
  readonly scale: number;
  readonly measures: boolean;
}) => {
  const gap = 3 * scale;
  const w = item.width / 2 + gap;
  const d = item.depth / 2 + gap;
  const handle = item.depth / 2 + 28 * scale;
  const room = roomAt(doc, item.x, item.y);
  const sides = [
    [0, -1, item.depth],
    [0, 1, item.depth],
    [-1, 0, item.width],
    [1, 0, item.width],
  ] as const;
  return (
    <>
      {measures &&
        room &&
        !traitsOf(item).hung &&
        sides.map(([x, y, size]) => {
          const direction = itemDirection(item, x, y);
          const from = toPlan(item, (x * size) / 2, (y * size) / 2);
          const free = distanceToWall(room, from, direction);
          if (free < 2) return null;
          const to = at(from, direction, free);
          const middle = at(from, direction, free / 2);
          const across = { x: -direction.y, y: direction.x };
          const lift = free / scale > 60 ? 9 * scale : 0;
          return (
            <g key={`${x}${y}`}>
              <path
                className={styles.measure}
                d={`M${round(from.x)} ${round(from.y)}L${round(to.x)} ${round(to.y)}`}
              />
              <Measure
                x={middle.x + across.x * lift}
                y={middle.y + across.y * lift}
                direction={direction}
                text={String(Math.round(free))}
                scale={scale}
              />
            </g>
          );
        })}
      <g transform={placeOf(item)}>
        <rect
          className={styles.frame}
          x={-w}
          y={-d}
          width={2 * w}
          height={2 * d}
        />
        <path className={styles.frame} d={`M0 ${-d}V${-handle}`} />
        <circle
          className={styles.handle}
          cy={-handle}
          r={7 * scale}
          pointerEvents="none"
        />
        <circle
          className={styles.grab}
          cy={-handle}
          r={18 * scale}
          {...hitOf({ kind: 'rotate', id: item.id })}
        />
      </g>
    </>
  );
};

/** The middle of the longest piece of a wall without door or window. */
const freeMiddle = (
  edge: Edge,
  openings: ReadonlyArray<RoomOpening>,
): number | null => {
  const taken = openings
    .filter((view) => view.edge.index === edge.index)
    .map(({ p0, p1 }) =>
      [p0, p1]
        .map((p) => dot(minus(p, edge.a), edge.u))
        .toSorted((a, b) => a - b),
    )
    .toSorted(([a], [b]) => a! - b!);
  let best = { length: 40, middle: null as number | null };
  let from = 0;
  for (const [start, end] of [...taken, [edge.length, edge.length]]) {
    const length = start! - from;
    if (length > best.length) best = { length, middle: from + length / 2 };
    from = Math.max(from, end!);
  }
  return best.middle;
};

/** The corners, walls and lengths of the selected room. */
export const RoomOverlay = ({
  room,
  openings,
  selection,
  scale,
}: {
  readonly room: Room;
  readonly openings: ReadonlyArray<RoomOpening>;
  readonly selection: Selection;
  readonly scale: number;
}) => {
  const { edges } = shapeOf(room);
  const wall = selection.kind === 'wall' ? selection.index : null;
  const corner = selection.kind === 'corner' ? selection.index : null;
  return (
    <>
      {edges.map(({ index, a, b, n }) => (
        <path
          key={index}
          className={`${styles.wallHandle} ${index === wall ? styles.wallSelected : ''}`}
          d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
          strokeWidth={12}
          pointerEvents="stroke"
          cursor={Math.abs(n.x) > Math.abs(n.y) ? 'ew-resize' : 'ns-resize'}
          {...hitOf({ kind: 'wall', id: room.id, index })}
        />
      ))}
      {openings.map(({ opening, owner, p0, p1 }) => (
        // Doors and windows stay within reach, over the walls.
        <path
          key={opening.id}
          d={`M${p0.x} ${p0.y}L${p1.x} ${p1.y}`}
          stroke="transparent"
          strokeWidth={28}
          pointerEvents="stroke"
          cursor="pointer"
          {...hitOf({ kind: 'opening', id: owner.id, opening: opening.id })}
        />
      ))}
      {edges.map(({ index, a, u, n, length }) => {
        if (length / scale < 34) return null;
        const spot = at(a, u, length / 2, n, 15 * scale);
        return (
          <Measure
            key={index}
            x={spot.x}
            y={spot.y}
            direction={u}
            text={centimetres(length)}
            scale={scale}
            className={styles.measureButton}
            {...hitOf({ kind: 'length', id: room.id, index })}
          />
        );
      })}
      {edges.map((edge) => {
        const { index, a, u, length } = edge;
        if (length / scale < 90) return null;
        const along = freeMiddle(edge, openings);
        if (along === null) return null;
        const spot = at(a, u, along);
        const arm = 3.5 * scale;
        return (
          <g
            key={index}
            transform={`translate(${round(spot.x)} ${round(spot.y)})`}
            cursor="copy"
            {...hitOf({ kind: 'middle', id: room.id, index })}
          >
            <title>Ajouter un coin</title>
            <circle className={styles.handle} r={6.5 * scale} />
            <path
              d={`M${-arm} 0H${arm}M0 ${-arm}V${arm}`}
              stroke="#111"
              strokeWidth={1.5 * scale}
            />
            <circle className={styles.grab} r={12 * scale} cursor="copy" />
          </g>
        );
      })}
      {room.points.map(({ x, y }, index) => {
        const half = 6 * scale;
        return (
          <g
            key={index}
            cursor="move"
            {...hitOf({ kind: 'corner', id: room.id, index })}
          >
            <rect
              className={`${styles.handle} ${index === corner ? styles.handleActive : ''}`}
              x={x - half}
              y={y - half}
              width={2 * half}
              height={2 * half}
            />
            <circle
              className={styles.grab}
              cx={x}
              cy={y}
              r={15 * scale}
              cursor="move"
            />
          </g>
        );
      })}
    </>
  );
};
