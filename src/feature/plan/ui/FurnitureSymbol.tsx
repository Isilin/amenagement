import { memo, type ReactNode } from 'react';

import { traitsOf } from '../model/catalog';
import type { Item } from '../model/types';
import styles from './Drawing.module.css';

type Sized = Pick<Item, 'type' | 'width' | 'depth'>;

const round = (value: number) => Math.round(value * 10) / 10;
const steps = (count: number) => Array.from({ length: count }, (_, k) => k);
/** From `from` to `to`, every `by`. */
const range = (from: number, to: number, by: number) =>
  steps(Math.max(0, Math.ceil((to - from) / by))).map((k) => from + k * by);

const FILL = styles.fill!;
const LINE = styles.line!;
const DARK = styles.dark!;

const box = (
  x: number,
  y: number,
  width: number,
  height: number,
  className = FILL,
  rx = 0,
) => (
  <rect
    key={`b${round(x)},${round(y)},${round(width)},${className}`}
    className={className}
    x={round(x)}
    y={round(y)}
    width={round(Math.max(0, width))}
    height={round(Math.max(0, height))}
    rx={rx || undefined}
  />
);
const line = (x0: number, y0: number, x1: number, y1: number) => (
  <path
    key={`l${round(x0)},${round(y0)},${round(x1)},${round(y1)}`}
    className={LINE}
    d={`M${round(x0)} ${round(y0)}L${round(x1)} ${round(y1)}`}
  />
);
const disc = (x: number, y: number, r: number, className = LINE) => (
  <circle
    key={`c${round(x)},${round(y)},${round(r)}`}
    className={className}
    cx={round(x)}
    cy={round(y)}
    r={round(r)}
  />
);
const oval = (
  x: number,
  y: number,
  rx: number,
  ry: number,
  className = FILL,
) => (
  <ellipse
    className={className}
    cx={round(x)}
    cy={round(y)}
    rx={round(rx)}
    ry={round(ry)}
  />
);

/** An item from above, centred on the origin, its back at the top. */
const draw = (item: Sized): ReactNode => {
  const { width: w, depth: d } = item;
  const { symbol, round: isRound } = traitsOf(item);
  const x0 = -w / 2;
  const y0 = -d / 2;
  const x1 = w / 2;
  const y1 = d / 2;
  const small = Math.min(w, d);
  const outline = (rx = 0) => box(x0, y0, w, d, FILL, rx);
  const crossed = (
    <>
      {line(x0, y0, x1, y1)}
      {line(x1, y0, x0, y1)}
    </>
  );

  switch (symbol) {
    case 'bed': {
      const count = w >= 120 ? 2 : 1;
      const pillow = (w - 20 - (count - 1) * 8) / count;
      const fold = y0 + d * 0.36;
      return (
        <>
          {outline()}
          {box(x0, y0, w, 8, LINE)}
          {steps(count).map((k) =>
            box(x0 + 10 + k * (pillow + 8), y0 + 14, pillow, 30, FILL, 6),
          )}
          {line(x0, fold, x1, fold)}
          {line(x0, fold, x0 + w * 0.3, fold + 22)}
        </>
      );
    }
    case 'sofa': {
      const seats = Math.max(1, Math.round((w - 36) / 65));
      return (
        <>
          {outline(6)}
          {box(x0 + 18, y0, w - 36, 20, LINE)}
          {box(x0, y0, 18, d, LINE, 4)}
          {box(x1 - 18, y0, 18, d, LINE, 4)}
          {steps(seats - 1).map((k) => {
            const x = x0 + 18 + ((w - 36) * (k + 1)) / seats;
            return line(x, y0 + 20, x, y1);
          })}
        </>
      );
    }
    case 'sofaL': {
      const middle = x0 + (w - 90) / 2;
      return (
        <>
          <path
            className={FILL}
            d={`M${x0} ${y0}H${x1}V${y1}H${x1 - 90}V${y0 + 90}H${x0}Z`}
          />
          {box(x0, y0, w, 20, LINE)}
          {box(x0, y0, 18, 90, LINE)}
          {line(x1 - 90, y0 + 90, x1, y0 + 90)}
          {line(middle, y0 + 20, middle, y0 + 90)}
        </>
      );
    }
    case 'arm':
      return (
        <>
          {outline(8)}
          {box(x0 + 14, y0, w - 28, 18, LINE)}
          {box(x0, y0, 14, d, LINE, 4)}
          {box(x1 - 14, y0, 14, d, LINE, 4)}
        </>
      );
    case 'table':
      return isRound ? (
        oval(0, 0, w / 2, d / 2)
      ) : (
        <>
          {outline(3)}
          {box(x0 + 6, y0 + 6, w - 12, d - 12, LINE, 2)}
        </>
      );
    case 'coffee':
      return outline(8);
    case 'chair':
      return (
        <>
          {box(x0 + 2, y0 + 6, w - 4, d - 6, FILL, 4)}
          {box(x0, y0, w, 7, FILL, 2)}
        </>
      );
    case 'dchair':
      return (
        <>
          {disc(0, 4, small / 2 - 6, FILL)}
          <path
            className={FILL}
            d={`M${x0 + 6} ${y0 + 12}Q0 ${y0 - 6} ${x1 - 6} ${y0 + 12}L${x1 - 10} ${y0 + 18}Q0 ${y0 + 4} ${x0 + 10} ${y0 + 18}Z`}
          />
        </>
      );
    case 'desk':
      return (
        <>
          {outline(2)}
          {box(-w * 0.2, y0 + 6, w * 0.4, 5, DARK)}
          {box(-w * 0.18, y0 + d * 0.45, w * 0.36, 12, LINE, 2)}
        </>
      );
    case 'wardrobe':
      return (
        <>
          {outline()}
          <path
            className={LINE}
            strokeDasharray="5 4"
            d={`M${x0 + 6} 0H${x1 - 6}`}
          />
          {range(x0 + 14, x1 - 8, 12).map((x) => line(x, -9, x + 5, 9))}
          {line(0, y1 - 3, 0, y1 - 12)}
        </>
      );
    case 'shelf': {
      const count = Math.max(1, Math.round(w / 40));
      return (
        <>
          {outline()}
          {steps(count - 1).map((k) => {
            const x = x0 + (w * (k + 1)) / count;
            return line(x, y0, x, y1);
          })}
        </>
      );
    }
    case 'drawers':
      return (
        <>
          {outline()}
          {line(x0 + 4, y1 - 5, x1 - 4, y1 - 5)}
          {w > 120 && line(0, y0, 0, y1 - 5)}
        </>
      );
    case 'tv':
      return (
        <>
          {outline()}
          {box(-w * 0.38, y0 + 5, w * 0.76, 5, DARK)}
        </>
      );
    case 'night':
      return (
        <>
          {outline(3)}
          {disc(0, 0, small * 0.24)}
        </>
      );
    case 'lamp':
      return (
        <>
          {disc(0, 0, w / 2, FILL)}
          {disc(0, 0, w / 5)}
          {line(x0, 0, x1, 0)}
          {line(0, x0, 0, x1)}
        </>
      );
    case 'plant':
      return (
        <>
          {steps(7).map((k) => (
            <ellipse
              key={k}
              className={FILL}
              cx={round(w * 0.27)}
              rx={round(w * 0.22)}
              ry={round(w * 0.12)}
              transform={`rotate(${round((k * 360) / 7)})`}
            />
          ))}
          {disc(0, 0, w * 0.16, FILL)}
        </>
      );
    case 'rug':
      return (
        <>
          {box(x0, y0, w, d, styles.rug, 2)}
          {box(x0 + 10, y0 + 10, w - 20, d - 20, LINE, 2)}
        </>
      );
    case 'mirror':
      return box(x0, y0, w, Math.max(d, 4), styles.glass);
    case 'bench':
      return (
        <>
          {outline()}
          {range(x0 + 12, x1, 22).map((x) => disc(x, y0 + 5, 2.5, DARK))}
        </>
      );
    case 'fridge':
      return (
        <>
          {outline()}
          {line(x0 + 4, y1 - 6, x1 - 4, y1 - 6)}
          {line(x0, y0, x1, y1 - 6)}
        </>
      );
    case 'stove':
      return (
        <>
          {outline()}
          {[-1, 1].flatMap((a) =>
            [-1, 1].map((b) => disc(a * w * 0.22, b * d * 0.2, small * 0.13)),
          )}
        </>
      );
    case 'sinkK':
      return (
        <>
          {outline()}
          {box(-w * 0.22, y0 + 8, w * 0.44, d - 18, LINE, 8)}
          {disc(0, -1, 3)}
          {disc(0, y0 + 5, 2, DARK)}
        </>
      );
    case 'counter':
      return (
        <>
          {outline()}
          {line(x0, y1 - 4, x1, y1 - 4)}
        </>
      );
    case 'washer':
      return (
        <>
          {outline(3)}
          {disc(0, 2, small * 0.32)}
        </>
      );
    case 'ledge':
      return (
        <>
          {outline()}
          {range(x0 + 10, x1 - 1, 10).map((x) => line(x, y0, x, y1))}
          {range(y0 + 10, y1 - 1, 10).map((y) => line(x0, y, x1, y))}
        </>
      );
    case 'cushion':
      return (
        <>
          {outline(small * 0.3)}
          {box(x0 + 6, y0 + 6, w - 12, d - 12, LINE, small * 0.24)}
          {disc(0, 0, 2.5, DARK)}
        </>
      );
    case 'radiator':
      return (
        <>
          {outline(2)}
          {range(x0 + 5, x1 - 2, 6).map((x) => line(x, y0 + 2, x, y1 - 2))}
        </>
      );
    case 'dw':
      return (
        <>
          {outline(2)}
          {box(x0 + 4, y0 + 4, w - 8, d - 14, LINE, 2)}
          {line(x0 + 6, y1 - 5, x1 - 6, y1 - 5)}
        </>
      );
    case 'corner':
      return <path className={FILL} d={`M${x0} ${y0}H${x1}L${x0} ${y1}Z`} />;
    case 'printer':
      return (
        <>
          {outline(2)}
          {box(x0 + 6, y0 + 6, w - 12, d - 12, LINE)}
          {disc(0, 0, small * 0.12, DARK)}
        </>
      );
    case 'bath':
      return (
        <>
          {outline(4)}
          {box(x0 + 7, y0 + 7, w - 14, d - 14, LINE, small * 0.3)}
          {disc(x0 + w * 0.2, 0, 3)}
        </>
      );
    case 'gaine':
      return (
        <>
          {box(x0, y0, w, d, DARK)}
          {crossed}
        </>
      );
    case 'shower':
      return (
        <>
          {outline()}
          {crossed}
          {disc(0, 0, 4, FILL)}
        </>
      );
    case 'basin':
      return (
        <>
          {outline(4)}
          {oval(0, d * 0.08, w * 0.33, d * 0.3, LINE)}
        </>
      );
    case 'wc':
      return (
        <>
          {box(x0, y0, w, 18, FILL, 3)}
          {oval(0, y0 + 18 + (d - 18) / 2, w / 2 - 1, (d - 18) / 2)}
        </>
      );
    default:
      return (
        <>
          {outline(2)}
          {line(x0, y0, x1, y1)}
        </>
      );
  }
};

export const FurnitureSymbol = memo(({ type, width, depth }: Sized) =>
  draw({ type, width, depth }),
);
FurnitureSymbol.displayName = 'FurnitureSymbol';

/** The symbol alone, to recognise it in a list. */
export const FurnitureThumbnail = ({ type, width, depth }: Sized) => {
  const size = Math.max(width, depth, 60) * 1.06;
  return (
    <svg
      viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`}
      className={styles.thumbnail}
      aria-hidden="true"
    >
      <FurnitureSymbol type={type} width={width} depth={depth} />
    </svg>
  );
};
