import {
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { analyzePlan } from '../model/analysis';
import { metres } from '../model/format';
import { planBox } from '../model/geometry';
import { itemById, roomById, selectedRoomId } from '../model/types';
import type { PlanDocument, Point } from '../model/types';
import { structureOf } from '../model/walls';
import {
  previewLayout,
  select,
  setTool,
  setViewport,
  shownDoc,
  useEditor,
  type Tool,
  type Viewport,
} from '../services/editor';
import { pathOf, round } from './drawing';
import styles from './Drawing.module.css';
import { Measure, OpeningSymbol, PlanDrawing } from './PlanDrawing';
import stage from './PlanStage.module.css';
import { ItemOverlay, RoomOverlay } from './SelectionOverlay';
import {
  MAX_SCALE,
  MIN_SCALE,
  usePlanGestures,
  type Sketch,
} from './usePlanGestures';

import { Button, FitIcon, MinusIcon, PlusIcon } from '@/ui';

const HINTS: Partial<Record<Tool, string>> = {
  room: 'Faites glisser d’un angle à l’autre de la pièce',
  outline: 'Touchez chaque coin de la pièce, puis le premier coin pour fermer',
  door: 'Touchez le mur où placer la porte',
  window: 'Touchez le mur où placer la fenêtre',
  french: 'Touchez le mur où placer la porte-fenêtre',
  passage: 'Touchez le mur à ouvrir',
};

const fitted = (
  doc: PlanDocument,
  size: { readonly width: number; readonly height: number },
): Viewport => {
  const { x0, y0, x1, y1 } = planBox(doc);
  const margin = 70;
  return {
    x: (x0 + x1) / 2,
    y: (y0 + y1) / 2,
    scale: Math.max(
      (x1 - x0 + 2 * margin) / Math.max(1, size.width),
      (y1 - y0 + 2 * margin) / Math.max(1, size.height),
    ),
  };
};

/** The room being drawn, with its lengths. */
const SketchView = ({
  sketch,
  doc,
  scale,
}: {
  readonly sketch: Sketch;
  readonly doc: PlanDocument;
  readonly scale: number;
}) => {
  const points: Array<Point> = [...(sketch.outline ?? [])];
  if (sketch.next && !sketch.closed) points.push(sketch.next);
  const sides = points
    .slice(0, sketch.closed ? points.length : -1)
    .map((a, i) => ({ a, b: points[(i + 1) % points.length]! }));
  const preview = sketch.opening;
  const view =
    preview &&
    structureOf({
      ...doc,
      rooms: doc.rooms.map((room) =>
        room.id === preview.roomId
          ? { ...room, openings: [preview.opening] }
          : { ...room, openings: [] },
      ),
    }).openings[0];
  return (
    <g pointerEvents="none">
      {sketch.outline && (
        <path
          className={`${styles.sketch} ${sketch.closed ? '' : styles.sketchOpen}`}
          d={pathOf(points, sketch.closed)}
        />
      )}
      {!sketch.closed &&
        points.map(({ x, y }, i) => (
          <circle
            key={i}
            className={styles.handle}
            cx={x}
            cy={y}
            r={(i === 0 && points.length > 3 ? 9 : 5) * scale}
          />
        ))}
      {sketch.outline &&
        sides.map(({ a, b }, i) => {
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          if (length / scale < 30) return null;
          return (
            <Measure
              key={i}
              x={(a.x + b.x) / 2}
              y={(a.y + b.y) / 2}
              direction={{ x: b.x - a.x, y: b.y - a.y }}
              text={`${metres(length)} m`}
              scale={scale}
            />
          );
        })}
      {view && (
        <g className={styles.ghost}>
          <OpeningSymbol view={view} selected />
        </g>
      )}
    </g>
  );
};

export const PlanStage = () => {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const state = useEditor();
  const { selection, overlays, tool } = state;
  const doc = shownDoc(state);
  // The report may lag behind the pointer while something moves.
  const report = analyzePlan(useDeferredValue(doc));

  useLayoutEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width > 0 && height > 0) setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const viewport =
    state.viewport ?? fitted(doc, size ?? { width: 600, height: 400 });
  const { scale } = viewport;
  const { sketch, handlers, cancel, finishOutline, removeLastCorner } =
    usePlanGestures(svg, viewport);

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const { target } = event;
    if (target instanceof HTMLElement && target.closest('input, select')) {
      return;
    }
    if (event.key === 'Escape') {
      if (cancel()) return;
      if (tool !== 'select') setTool('select');
      else if (state.preview !== null) previewLayout(null);
      else select(null);
    } else if (sketch.outline && event.key === 'Enter') {
      event.preventDefault();
      finishOutline();
    } else if (
      sketch.outline &&
      (event.key === 'Backspace' || event.key === 'Delete')
    ) {
      event.preventDefault();
      removeLastCorner();
    }
  });
  useEffect(() => {
    // Before the shortcuts of the editor: a sketch goes first.
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () =>
      window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  const item =
    selection?.kind === 'item' ? itemById(doc, selection.id) : undefined;
  const roomId = selectedRoomId(selection);
  const room = roomId ? roomById(doc, roomId) : undefined;
  const width = (size?.width ?? 600) * scale;
  const height = (size?.height ?? 400) * scale;
  const zoom = (by: number) => {
    const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale * by));
    setViewport({ ...viewport, scale: next });
  };
  const idle = tool === 'select' && state.preview === null;
  const reach = Math.max(width, height);

  return (
    <div className={stage.stage}>
      <svg
        ref={svg}
        role="img"
        aria-label={`Plan vu du dessus : ${doc.rooms.map(({ name }) => name).join(', ')}`}
        className={`${stage.plan} ${idle ? styles.selectable : stage.drawing}`}
        viewBox={`${viewport.x - width / 2} ${viewport.y - height / 2} ${width} ${height}`}
        {...handlers}
      >
        {size && (
          <>
            <PlanDrawing
              doc={doc}
              settled={item && state.base ? state.base.items : doc.items}
              report={report}
              scale={scale}
              overlays={overlays}
              itemId={item?.id ?? null}
              roomId={roomId}
              openingId={selection?.kind === 'opening' ? selection.id : null}
            />
            {idle && item && (
              <ItemOverlay
                doc={doc}
                item={item}
                scale={scale}
                measures={overlays.measures}
              />
            )}
            {idle && room && selection && selection.kind !== 'opening' && (
              <RoomOverlay
                room={room}
                openings={structureOf(doc).byRoom.get(room.id) ?? []}
                selection={selection}
                scale={scale}
              />
            )}
            {sketch.guides.map((guide) =>
              'x' in guide ? (
                <path
                  key={`x${guide.x}`}
                  className={styles.guide}
                  d={`M${round(guide.x)} ${round(viewport.y - reach)}v${round(2 * reach)}`}
                />
              ) : (
                <path
                  key={`y${guide.y}`}
                  className={styles.guide}
                  d={`M${round(viewport.x - reach)} ${round(guide.y)}h${round(2 * reach)}`}
                />
              ),
            )}
            <SketchView sketch={sketch} doc={doc} scale={scale} />
          </>
        )}
      </svg>
      <svg
        viewBox="-25 -25 50 50"
        className={stage.compass}
        role="img"
        aria-label="Direction du nord"
      >
        <g transform={`rotate(${doc.north})`}>
          <circle
            r="22"
            fill="var(--panel)"
            stroke="var(--ink)"
            strokeWidth="1.5"
          />
          <path d="M0-17L6 4H-6Z" fill="var(--ink)" />
          <path
            d="M0 17L6 4H-6Z"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.2"
          />
          <text
            y="1"
            fontSize="9"
            fontWeight="800"
            textAnchor="middle"
            fill="var(--panel)"
          >
            N
          </text>
        </g>
      </svg>
      <div className={stage.ruler} aria-hidden="true">
        <i style={{ width: 100 / scale }} />1 m
      </div>
      <div className={stage.zoom}>
        <Button icon aria-label="Zoomer" onClick={() => zoom(0.8)}>
          <PlusIcon />
        </Button>
        <Button icon aria-label="Dézoomer" onClick={() => zoom(1.25)}>
          <MinusIcon />
        </Button>
        <Button
          icon
          aria-label="Voir tout le plan"
          onClick={() => setViewport(null)}
        >
          <FitIcon />
        </Button>
      </div>
      {HINTS[tool] && <p className={stage.hint}>{HINTS[tool]}</p>}
      {tool === 'select' && doc.rooms.length === 0 && (
        <p className={stage.hint}>
          Le plan est vide : dessinez une pièce pour commencer
        </p>
      )}
    </div>
  );
};
