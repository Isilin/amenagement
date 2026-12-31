import { Fragment, memo, useId } from 'react';

import type { PlanReport, RoomReport } from '../model/analysis';
import { roomContext } from '../model/analysis';
import { traitsOf } from '../model/catalog';
import { squareMetres } from '../model/format';
import {
  at,
  boxOf,
  itemCorners,
  itemsIn,
  labelSpot,
  shapeOf,
  type Box,
} from '../model/geometry';
import { clearZones, parentsOf } from '../model/relations';
import type { Item, PlanDocument, Room } from '../model/types';
import { structureOf, wallCorners, type RoomOpening } from '../model/walls';
import type { Overlay } from '../services/editor';
import {
  hitOf,
  lightImage,
  pathOf,
  placeOf,
  readableAngle,
  round,
  shorten,
} from './drawing';
import styles from './Drawing.module.css';
import { FurnitureSymbol } from './FurnitureSymbol';

const cx = (...names: Array<string | false | undefined>) =>
  names.filter(Boolean).join(' ');

/** Font size of the labels, in pixels. */
const TEXT = 12.5;

export const OpeningSymbol = ({
  view,
  selected = false,
}: {
  readonly view: RoomOpening;
  readonly selected?: boolean;
}) => {
  const { opening, owner, p0, u, ownerN, length, outside, edge } = view;
  const { kind, hinge, inward } = opening;
  // Drawn along x: the room is on the side of positive y.
  const angle = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  const out = outside && view.rooms.length === 1 ? 20 : 4;
  const top = -out;
  const height = out === 20 ? 20 : 8;
  const side = inward ? 1 : -1;
  const pivot = hinge === 'end' ? length : 0;
  const tip = hinge === 'end' ? 0 : length;
  const sweep = (hinge === 'end' ? 1 : -1) * side > 0 ? 1 : 0;
  // The normal into the owner is u turned clockwise, or the other way round.
  const flip = u.x * ownerN.y - u.y * ownerN.x > 0 ? 1 : -1;
  return (
    <g
      transform={`translate(${round(p0.x)} ${round(p0.y)}) rotate(${round(angle)}) scale(1 ${flip})`}
    >
      {(kind === 'window' || kind === 'french') && (
        <>
          <rect
            className={styles.window}
            y={top}
            width={round(length)}
            height={height}
          />
          <path
            className={styles.line}
            d={`M0 ${top + height / 2}H${round(length)}${kind === 'french' ? `M0 ${top + height / 4}H${round(length)}` : ''}`}
          />
        </>
      )}
      {kind === 'door' && (
        <>
          <path
            className={styles.leaf}
            d={`M${round(pivot)} 0V${round(side * length)}`}
          />
          <path
            className={styles.swing}
            d={`M${round(pivot)} ${round(side * length)}A${round(length)} ${round(length)} 0 0 ${sweep} ${round(tip)} 0`}
          />
        </>
      )}
      {kind === 'passage' && (
        <path className={styles.swing} d={`M0 0H${round(length)}`} />
      )}
      <rect
        className={cx(styles.opening, selected && styles.openingSelected)}
        y={-14}
        width={round(length)}
        height={28}
        data-edge={edge.index}
        {...hitOf({ kind: 'opening', id: owner.id, opening: opening.id })}
      />
    </g>
  );
};

const BAGUA = [
  ['Prospérité', 'Renommée', 'Amour'],
  ['Famille', 'Santé', 'Enfants'],
  ['Connaissance', 'Carrière', 'Amis et voyages'],
] as const;
const BAGUA_ROOMS: ReadonlySet<string> = new Set([
  'sejour',
  'chambre',
  'bureau',
  'entree',
]);

/** The nine areas of feng shui, read from the main door. */
const Bagua = ({
  doc,
  room,
  text,
}: {
  readonly doc: PlanDocument;
  readonly room: Room;
  readonly text: number;
}) => {
  const { main } = roomContext(doc, room);
  if (!main) return null;
  const { x0, y0, x1, y1 } = shapeOf(room).box;
  const w = (x1 - x0) / 3;
  const h = (y1 - y0) / 3;
  const { n } = main;
  // The door is always on the side of "Carrière".
  const nameAt = (i: number, j: number) => {
    if (Math.abs(n.y) >= Math.abs(n.x)) {
      return n.y < 0 ? BAGUA[j]![i]! : BAGUA[2 - j]![2 - i]!;
    }
    return n.x > 0 ? BAGUA[2 - i]![j]! : BAGUA[i]![2 - j]!;
  };
  return (
    <>
      <path
        className={styles.bagua}
        d={[1, 2]
          .map((k) => `M${x0 + w * k} ${y0}V${y1}M${x0} ${y0 + h * k}H${x1}`)
          .join('')}
      />
      {[0, 1, 2].flatMap((j) =>
        [0, 1, 2].map((i) => (
          <text
            key={`${i}${j}`}
            className={styles.baguaText}
            x={round(x0 + w * (i + 0.5))}
            y={round(y0 + h * (j + 0.5))}
            fontSize={round(text * 0.95)}
          >
            {nameAt(i, j)}
          </text>
        )),
      )}
    </>
  );
};

interface Label {
  readonly room: Room;
  readonly details: string;
  readonly box: Box;
}

/** The name and area of each room, away from the furniture. */
const labelsOf = (
  doc: PlanDocument,
  items: ReadonlyArray<Item>,
  report: PlanReport | null,
  scale: number,
): Array<Label> => {
  const obstacles = items
    .filter((item) => !traitsOf(item).flat)
    .map((item) => boxOf(itemCorners(item)));
  return doc.rooms.map((room) => {
    const area = squareMetres(shapeOf(room).area);
    const score = report?.rooms.get(room.id)?.score;
    const long = score == null ? area : `${area} · note ${score}`;
    const width = Math.max(room.name.length * 7.6, long.length * 6.3) + 20;
    // The lengths of the walls show there once the room is selected.
    const lengths = shapeOf(room).edges.map(({ a, u, n, length }) => {
      const { x, y } = at(a, u, length / 2, n, 15 * scale);
      const [w, h] = Math.abs(u.x) > Math.abs(u.y) ? [18, 9] : [9, 18];
      return {
        x0: x - w * scale,
        y0: y - h * scale,
        x1: x + w * scale,
        y1: y + h * scale,
      };
    });
    const box = labelSpot(room, width * scale, 42 * scale, [
      ...obstacles,
      ...lengths,
    ]);
    const fits = (box.x1 - box.x0) / scale >= long.length * 6.3 + 14;
    return { room, details: fits ? long : area, box };
  });
};

const RoomLabel = ({
  label: { room, details, box },
  scale,
}: {
  readonly label: Label;
  readonly scale: number;
}) => {
  const width = (box.x1 - box.x0) / scale - 14;
  const x = round(box.x0 + 10 * scale);
  const y = box.y0 + 20 * scale;
  return (
    <>
      <text
        className={styles.name}
        x={x}
        y={round(y)}
        fontSize={round(TEXT * 1.1 * scale)}
        strokeWidth={round(4 * scale)}
        {...hitOf({ kind: 'room', id: room.id })}
      >
        {shorten(room.name, Math.max(3, Math.floor(width / 7.2)))}
      </text>
      <text
        className={styles.details}
        x={x}
        y={round(y + 16 * scale)}
        fontSize={round(TEXT * 0.95 * scale)}
        strokeWidth={round(4 * scale)}
      >
        {details}
      </text>
    </>
  );
};

const ItemView = memo(
  ({
    item,
    selected,
    flag,
  }: {
    readonly item: Item;
    readonly selected: boolean;
    readonly flag: 'error' | 'warning' | undefined;
  }) => (
    <g
      className={cx(
        styles.item,
        selected && styles.selected,
        !selected && flag === 'error' && styles.wrong,
        !selected && flag === 'warning' && styles.doubtful,
      )}
      transform={placeOf(item)}
      {...hitOf({ kind: 'item', id: item.id })}
    >
      <FurnitureSymbol type={item.type} width={item.width} depth={item.depth} />
    </g>
  ),
);
ItemView.displayName = 'ItemView';

const Analysis = ({
  report,
  scale,
  paths,
}: {
  readonly report: RoomReport;
  readonly scale: number;
  readonly paths: boolean;
}) => {
  const arm = 10 * scale;
  return (
    <>
      {paths &&
        report.paths.map(
          ({ points, narrow }, i) =>
            points.length > 1 && (
              <path
                key={i}
                className={cx(styles.path, narrow && styles.narrow)}
                d={pathOf(points, false)}
              />
            ),
        )}
      {paths &&
        report.unreachable.map(({ x, y }, i) => (
          <path
            key={i}
            className={styles.missed}
            d={`M${x - arm} ${y - arm}l${2 * arm} ${2 * arm}m0 ${-2 * arm}l${-2 * arm} ${2 * arm}`}
          />
        ))}
      {report.marks.map(({ x, y, label }) => (
        <Fragment key={label}>
          <circle
            className={styles.mark}
            cx={round(x)}
            cy={round(y)}
            r={round(16 * scale)}
          />
          <text
            className={styles.markText}
            x={round(x)}
            y={round(y + 30 * scale)}
            fontSize={round(TEXT * scale)}
            strokeWidth={round(3 * scale)}
          >
            {label}
          </text>
        </Fragment>
      ))}
    </>
  );
};

interface Props {
  readonly doc: PlanDocument;
  /** The furniture before it started moving: room names stay in place. */
  readonly settled: ReadonlyArray<Item>;
  readonly report: PlanReport | null;
  /** Centimetres per pixel: labels keep their size on screen. */
  readonly scale: number;
  readonly overlays: Readonly<Record<Overlay, boolean>>;
  readonly itemId: string | null;
  readonly roomId: string | null;
  readonly openingId: string | null;
}

/** The plan itself: rooms, walls, openings and furniture. */
export const PlanDrawing = memo(function PlanDrawing({
  doc,
  settled,
  report,
  scale,
  overlays,
  itemId,
  roomId,
  openingId,
}: Props) {
  const id = useId();
  const labels = labelsOf(doc, settled, report, scale);
  const { walls, openings } = structureOf(doc);
  const attached = new Set(
    doc.rooms.flatMap((room) => [...parentsOf(itemsIn(doc, room)).keys()]),
  );
  const flags = new Map(
    [...(report?.rooms.values() ?? [])].flatMap((room) => [...room.flagged]),
  );
  const blocked = new Set(
    [...(report?.rooms.values() ?? [])].flatMap((room) => [
      ...room.blockedZones,
    ]),
  );
  // Rugs lie under the rest.
  const items = [
    ...doc.items.filter((item) => traitsOf(item).flat),
    ...doc.items.filter((item) => !traitsOf(item).flat),
  ];

  return (
    <>
      <defs>
        <pattern
          id={`${id}grid`}
          width="50"
          height="50"
          patternUnits="userSpaceOnUse"
        >
          <path d="M50 0H0V50" className={styles.grid} />
        </pattern>
      </defs>
      {doc.rooms.map((room) => {
        const { x0, y0, x1, y1 } = shapeOf(room).box;
        const outline = pathOf(room.points);
        const light = report?.rooms.get(room.id)?.light;
        return (
          <g key={room.id}>
            <path
              className={cx(
                styles.floor,
                room.type === 'loggia' && styles.outside,
                room.id === roomId && styles.floorSelected,
              )}
              d={outline}
              {...hitOf({ kind: 'floor', id: room.id })}
            />
            <path
              className={styles.still}
              d={outline}
              fill={`url(#${id}grid)`}
            />
            {overlays.light && light && (
              <image
                className={styles.still}
                href={lightImage(light)}
                x={x0}
                y={y0}
                width={light.columns * light.cell}
                height={light.rows * light.cell}
                preserveAspectRatio="none"
              />
            )}
            {overlays.bagua && BAGUA_ROOMS.has(room.type) && (
              <g clipPath={`url(#${id}${room.id})`}>
                <clipPath id={`${id}${room.id}`}>
                  <path d={outline} />
                </clipPath>
                <rect
                  x={x0}
                  y={y0}
                  width={x1 - x0}
                  height={y1 - y0}
                  fill="none"
                />
                <Bagua doc={doc} room={room} text={TEXT * scale} />
              </g>
            )}
          </g>
        );
      })}

      {doc.items.map((item) => {
        if (attached.has(item.id)) return null;
        if (!overlays.clearance && item.id !== itemId) return null;
        return (
          <g key={item.id} transform={placeOf(item)}>
            {clearZones(item).map((zone, i) => (
              <rect
                key={i}
                className={cx(
                  styles.zone,
                  blocked.has(`${item.id}:${i}`) && styles.zoneBlocked,
                )}
                x={zone.x0}
                y={zone.y0}
                width={zone.x1 - zone.x0}
                height={zone.y1 - zone.y0}
              />
            ))}
          </g>
        );
      })}
      {items.map((item) => (
        <ItemView
          key={item.id}
          item={item}
          selected={item.id === itemId}
          flag={flags.get(item.id)}
        />
      ))}

      <path
        className={styles.wall}
        d={walls
          .filter(({ bottom, top }) => bottom === 0 && top >= doc.ceiling - 0.5)
          .map((wall) => pathOf(wallCorners(wall)))
          .join('')}
      />
      {openings.map((view) => (
        <OpeningSymbol
          key={view.owner.id + view.opening.id}
          view={view}
          selected={view.opening.id === openingId}
        />
      ))}

      {report &&
        doc.rooms.map((room) => {
          const own = report.rooms.get(room.id);
          return (
            own && (
              <Analysis
                key={room.id}
                report={own}
                scale={scale}
                paths={overlays.paths}
              />
            )
          );
        })}

      {doc.items.map((item) => {
        if (attached.has(item.id) || traitsOf(item).flat) return null;
        const wide = item.width / scale;
        if (Math.min(item.width, item.depth) / scale < 30 || wide < 54) {
          return null;
        }
        const { x, y } = item;
        const hidden = labels.some(
          ({ box }) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1,
        );
        if (hidden) return null;
        return (
          <text
            key={item.id}
            className={cx(
              styles.itemName,
              item.id === itemId && styles.itemNameSelected,
            )}
            x={round(item.x)}
            y={round(item.y)}
            fontSize={round(TEXT * 0.92 * scale)}
            strokeWidth={round(3 * scale)}
          >
            {shorten(item.name, Math.max(4, Math.floor(wide / 7)))}
          </text>
        );
      })}
      {labels.map((label) => (
        <RoomLabel key={label.room.id} label={label} scale={scale} />
      ))}
    </>
  );
});

/** A length written along a line of the plan. */
export const Measure = ({
  x,
  y,
  direction,
  text,
  scale,
  className = '',
  ...props
}: {
  readonly x: number;
  readonly y: number;
  readonly direction: { readonly x: number; readonly y: number };
  readonly text: string;
  readonly scale: number;
  readonly className?: string;
  readonly 'data-hit'?: string;
}) => (
  <text
    className={cx(styles.measureText, className)}
    transform={`translate(${round(x)} ${round(y)}) rotate(${round(readableAngle(direction))})`}
    fontSize={round(TEXT * scale)}
    strokeWidth={round(4 * scale)}
    {...props}
  >
    {text}
  </text>
);
