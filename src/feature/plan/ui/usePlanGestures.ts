import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';

import {
  addRoom,
  insertCorner,
  isValidOutline,
  clockwise,
  linkedWalls,
  moveCorner,
  moveItem,
  moveRoom,
  moveWall,
  nearestWall,
  newOpening,
  openingAt,
  putOpening,
  replaceRoom,
  tidyRoom,
} from '../model/edit';
import { dot, minus, roomAt, shapeOf, type Edge } from '../model/geometry';
import { rectangle } from '../model/samples';
import {
  allCorners,
  otherCorners,
  snapItem,
  snapPoint,
  snapRoomMove,
  snapWallMove,
  type Guide,
} from '../model/snap';
import {
  clamp,
  itemById,
  roomById,
  turn,
  uid,
  type Opening,
  type PlanDocument,
  type Point,
} from '../model/types';
import {
  cancelLive,
  edit,
  editLive,
  endLive,
  select,
  setTool,
  setViewport,
  useEditor,
  type Tool,
  type Viewport,
} from '../services/editor';
import { readHit } from './drawing';

/** What is being drawn, not in the plan yet. */
export interface Sketch {
  readonly guides: ReadonlyArray<Guide>;
  readonly outline?: ReadonlyArray<Point>;
  /** The outline is a closed rectangle. */
  readonly closed?: boolean;
  /** Where the next corner would go. */
  readonly next?: Point;
  readonly opening?: { readonly roomId: string; readonly opening: Opening };
}

const NOTHING: Sketch = { guides: [] };
/** Pixels: under this, a press is a click. */
const CLICK = 4;
const MAGNET = 9;
export const MIN_SCALE = 0.08;
export const MAX_SCALE = 12;

interface Gesture {
  readonly move: (to: Point, event: PointerEvent) => void;
  /** Pixels moved are under CLICK when `moved` is false. */
  readonly end?: (moved: boolean) => void;
  /** Moves the view: a second finger does not cancel it. */
  readonly pan?: boolean;
}

const isOpening = (tool: Tool) =>
  tool !== 'select' && tool !== 'room' && tool !== 'outline';

const tidyAll = (doc: PlanDocument): PlanDocument => {
  const rooms = doc.rooms.map(tidyRoom);
  return rooms.every((room, i) => room === doc.rooms[i])
    ? doc
    : { ...doc, rooms };
};

/** Pointers, wheel and drawing tools of the plan. */
export const usePlanGestures = (
  svg: RefObject<SVGSVGElement | null>,
  viewport: Viewport,
) => {
  const [sketch, setSketch] = useState<Sketch>(NOTHING);
  const tool = useEditor((state) => state.tool);
  const gesture = useRef<Gesture | null>(null);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const pinch = useRef<{ distance: number; view: Viewport; at: Point } | null>(
    null,
  );
  const frame = useRef(0);
  const view = useRef(viewport);
  useEffect(() => {
    view.current = viewport;
  }, [viewport]);

  /** From the screen to the plan. */
  const toPlan = (
    { clientX, clientY }: { clientX: number; clientY: number },
    from = view.current,
  ): Point => {
    const box = svg.current!.getBoundingClientRect();
    return {
      x: from.x + (clientX - box.left - box.width / 2) * from.scale,
      y: from.y + (clientY - box.top - box.height / 2) * from.scale,
    };
  };
  const reach = () => MAGNET * view.current.scale;

  /* ---- what can be dragged ---- */

  const panning = (event: ReactPointerEvent, floor?: string): Gesture => {
    const start = view.current;
    const { clientX, clientY } = event;
    return {
      pan: true,
      move: (_, to) =>
        setViewport({
          ...start,
          x: start.x - (to.clientX - clientX) * start.scale,
          y: start.y - (to.clientY - clientY) * start.scale,
        }),
      end: (moved) => {
        if (!moved) select(floor ? { kind: 'room', id: floor } : null);
      },
    };
  };

  const movingItem = (doc: PlanDocument, id: string, from: Point): Gesture => {
    const item = itemById(doc, id)!;
    select({ kind: 'item', id });
    return {
      move: (to, event) => {
        const x = item.x + to.x - from.x;
        const y = item.y + to.y - from.y;
        const place = event.altKey
          ? { x: Math.round(x), y: Math.round(y) }
          : snapItem(item, { x, y }, roomAt(doc, x, y));
        editLive(moveItem(doc, id, place));
      },
      end: () => endLive(),
    };
  };

  const turningItem = (doc: PlanDocument, id: string): Gesture => {
    const item = itemById(doc, id)!;
    return {
      move: (to, event) => {
        const angle =
          (Math.atan2(to.y - item.y, to.x - item.x) * 180) / Math.PI + 90;
        const step = event.shiftKey || event.altKey ? 1 : 15;
        editLive(
          moveItem(doc, id, {
            rotation: turn(Math.round(angle / step) * step),
          }),
        );
      },
      end: () => endLive(),
    };
  };

  const movingRoom = (doc: PlanDocument, id: string, from: Point): Gesture => {
    const room = roomById(doc, id)!;
    select({ kind: 'room', id });
    return {
      move: (to) => {
        const { value, guides } = snapRoomMove(
          doc,
          room,
          minus(to, from),
          reach() * 1.6,
        );
        setSketch({ guides });
        editLive(moveRoom(doc, id, value));
      },
      end: () => endLive(),
    };
  };

  const movingCorner = (
    doc: PlanDocument,
    id: string,
    index: number,
  ): Gesture => {
    const { linked } = useEditor.getState();
    const others = otherCorners(doc, id, index);
    return {
      move: (to, event) => {
        const { value, guides } = event.altKey
          ? { value: to, guides: [] }
          : snapPoint(to, others, reach());
        setSketch({ guides });
        const next = moveCorner(doc, id, index, value, linked);
        // An impossible outline: the corner waits where it was last fine.
        if (next !== doc) editLive(next);
      },
      end: (moved) => {
        if (moved) endLive(tidyAll);
        else select({ kind: 'corner', roomId: id, index });
      },
    };
  };

  const movingWall = (
    doc: PlanDocument,
    id: string,
    index: number,
    from: Point,
  ): Gesture => {
    const { linked } = useEditor.getState();
    const walls = linkedWalls(doc, id, index).slice(0, linked ? undefined : 1);
    const edges: Array<Edge> = walls.map(({ edge }) => edge);
    const { n } = edges[0]!;
    const corners = roomById(doc, id)!.points.length;
    return {
      move: (to, event) => {
        const wanted = dot(minus(to, from), n);
        const { value, guides } = event.altKey
          ? { value: Math.round(wanted), guides: [] }
          : snapWallMove(doc, edges, wanted, reach());
        setSketch({ guides });
        const by = { x: n.x * value, y: n.y * value };
        const next = value === 0 ? doc : moveWall(doc, id, index, by, linked);
        if (next !== doc || value === 0) editLive(next);
      },
      end: (moved) => {
        if (!moved) {
          select({ kind: 'wall', roomId: id, index, typing: true });
          return;
        }
        endLive(tidyAll);
        const now = roomById(useEditor.getState().doc, id);
        select(
          now?.points.length === corners
            ? { kind: 'wall', roomId: id, index }
            : { kind: 'room', id },
          true,
        );
      },
    };
  };

  const addingCorner = (
    doc: PlanDocument,
    id: string,
    index: number,
    from: Point,
  ): Gesture => {
    const divided = replaceRoom(doc, id, (room) =>
      insertCorner(room, index, from),
    );
    const drag = movingCorner(divided, id, index + 1);
    return {
      move: drag.move,
      end: (moved) => {
        if (moved) endLive(tidyAll);
        else edit(() => divided);
        select({ kind: 'corner', roomId: id, index: index + 1 });
      },
    };
  };

  const movingOpening = (
    doc: PlanDocument,
    id: string,
    openingId: string,
    from: Point,
  ): Gesture | null => {
    const room = roomById(doc, id);
    const opening = room?.openings.find((other) => other.id === openingId);
    const edge = room && opening && shapeOf(room).edges[opening.edge];
    if (!room || !opening || !edge) return null;
    select({ kind: 'opening', roomId: id, id: openingId });
    // Where it was grabbed, along its wall.
    const grabbed =
      dot(minus(from, edge.a), edge.u) - opening.offset - opening.width / 2;
    return {
      move: (to) => {
        const spot = nearestWall([room], to, 60 + reach()) ?? {
          room,
          edge,
          along: clamp(dot(minus(to, edge.a), edge.u), 0, edge.length),
        };
        const same = spot.edge === edge;
        editLive(
          putOpening(
            doc,
            id,
            openingAt(
              { ...spot, along: spot.along - (same ? grabbed : 0) },
              opening,
            ),
          ),
        );
      },
      end: () => endLive(),
    };
  };

  /* ---- drawing tools ---- */

  const finishRoom = (points: ReadonlyArray<Point>) => {
    setSketch(NOTHING);
    const outline = clockwise(points);
    if (!isValidOutline(outline)) return;
    const { rooms } = useEditor.getState().doc;
    const room = {
      ...rectangle(`Pièce ${rooms.length + 1}`, 'autre', 0, 0, 0, 0),
      id: uid(),
      points: outline,
    };
    edit((doc) => addRoom(doc, room));
    setTool('select');
    select({ kind: 'room', id: room.id });
  };

  const drawingRectangle = (doc: PlanDocument, start: Point): Gesture => {
    const corners = allCorners(doc);
    const from = snapPoint(start, corners, reach()).value;
    let points: Array<Point> = [];
    return {
      move: (to) => {
        const { value, guides } = snapPoint(to, corners, reach());
        points = [
          from,
          { x: value.x, y: from.y },
          value,
          { x: from.x, y: value.y },
        ];
        setSketch({ guides, outline: points, closed: true });
      },
      end: (moved) => {
        if (moved) finishRoom(points);
        else setSketch(NOTHING);
      },
    };
  };

  /** Aligned with the corners already there, those of the outline first. */
  const outlinePoint = (doc: PlanDocument, to: Point) =>
    snapPoint(to, [...(sketch.outline ?? []), ...allCorners(doc)], reach());

  const closes = (to: Point): boolean => {
    const first = sketch.outline?.[0];
    return (
      !!first &&
      sketch.outline!.length > 2 &&
      Math.hypot(first.x - to.x, first.y - to.y) < 14 * view.current.scale
    );
  };

  const drawingOutline = (doc: PlanDocument, start: Point): Gesture => {
    let to = start;
    return {
      move: (point) => {
        to = point;
        const { value, guides } = outlinePoint(doc, point);
        setSketch((now) => ({ ...now, guides, next: value }));
      },
      end: () => {
        const outline = sketch.outline ?? [];
        if (closes(to)) {
          finishRoom(outline);
          return;
        }
        const { value } = outlinePoint(doc, to);
        const last = outline.at(-1);
        if (last && last.x === value.x && last.y === value.y) return;
        setSketch({ guides: [], outline: [...outline, value], next: value });
      },
    };
  };

  const openingSketch = (doc: PlanDocument, to: Point): Sketch => {
    if (!isOpening(tool)) return NOTHING;
    const spot = nearestWall(doc.rooms, to, 40 + 20 * view.current.scale);
    if (!spot) return NOTHING;
    return {
      guides: [],
      opening: {
        roomId: spot.room.id,
        opening: newOpening(
          spot,
          tool as Exclude<Tool, 'select' | 'room' | 'outline'>,
        ),
      },
    };
  };

  const placingOpening = (doc: PlanDocument, start: Point): Gesture => {
    let current = openingSketch(doc, start);
    setSketch(current);
    return {
      move: (to) => {
        current = openingSketch(doc, to);
        setSketch(current);
      },
      end: () => {
        setSketch(NOTHING);
        if (!current.opening) return;
        const { roomId, opening } = current.opening;
        edit((plan) => putOpening(plan, roomId, opening));
        setTool('select');
        select({ kind: 'opening', roomId, id: opening.id });
      },
    };
  };

  /* ---- pointers ---- */

  const begin = (event: ReactPointerEvent): Gesture | null => {
    const { doc, preview } = useEditor.getState();
    const from = toPlan(event);
    const hit = event.button === 1 ? null : readHit(event.target);
    if (event.button === 1) return panning(event);
    if (tool === 'room') return drawingRectangle(doc, from);
    if (tool === 'outline') return drawingOutline(doc, from);
    if (tool !== 'select') return placingOpening(doc, from);
    // While a proposal is on screen, the plan can only be looked at.
    if (preview !== null) return panning(event);
    switch (hit?.kind) {
      case 'item':
        return movingItem(doc, hit.id, from);
      case 'rotate':
        return turningItem(doc, hit.id);
      case 'room':
        return movingRoom(doc, hit.id, from);
      case 'corner':
        return movingCorner(doc, hit.id, hit.index);
      case 'middle':
        return addingCorner(doc, hit.id, hit.index, from);
      case 'wall':
        return movingWall(doc, hit.id, hit.index, from);
      case 'length':
        return {
          move: () => {},
          end: () =>
            select({
              kind: 'wall',
              roomId: hit.id,
              index: hit.index,
              typing: true,
            }),
        };
      case 'opening':
        return movingOpening(doc, hit.id, hit.opening, from);
      case 'floor':
        return panning(event, hit.id);
      default:
        return panning(event);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.pointerType === 'mouse' && event.button > 1) return;
    // The plan takes the keyboard back from a field.
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (pointers.current.size === 2) {
      // Two fingers move the view: what the first one did is undone.
      if (!gesture.current?.pan) cancelLive();
      gesture.current = null;
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      const middle = { clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 };
      pinch.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        view: view.current,
        at: toPlan(middle),
      };
      setSketch((now) => ({ ...NOTHING, outline: now.outline }));
      return;
    }
    if (pointers.current.size > 2) return;
    press.current = { x: event.clientX, y: event.clientY, moved: false };
    gesture.current = begin(event);
  };

  /** Puts a point of the plan under a point of the screen. */
  const hold = (point: Point, at: Point, scale: number) => {
    const box = svg.current!.getBoundingClientRect();
    setViewport({
      x: point.x - (at.x - box.left - box.width / 2) * scale,
      y: point.y - (at.y - box.top - box.height / 2) * scale,
      scale,
    });
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (pointers.current.has(event.pointerId)) {
      pointers.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });
    }
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const scale = clamp(
        (pinch.current.view.scale * pinch.current.distance) / distance,
        MIN_SCALE,
        MAX_SCALE,
      );
      hold(pinch.current.at, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, scale);
      return;
    }
    const native = event.nativeEvent;
    const from = press.current;
    if (!gesture.current || !from) {
      if (event.pointerType === 'touch' || tool === 'select') return;
      hover(native);
      return;
    }
    if (!from.moved) {
      const distance = Math.hypot(
        event.clientX - from.x,
        event.clientY - from.y,
      );
      if (distance < CLICK) return;
      from.moved = true;
    }
    // One change per image on screen, whatever the pace of the mouse.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() =>
      gesture.current?.move(toPlan(native), native),
    );
  };

  const hover = (event: PointerEvent) => {
    const { doc } = useEditor.getState();
    const to = toPlan(event);
    if (tool === 'outline' || tool === 'room') {
      const { value, guides } =
        tool === 'outline'
          ? outlinePoint(doc, to)
          : snapPoint(to, allCorners(doc), reach());
      setSketch((now) => ({ outline: now.outline, guides, next: value }));
    } else {
      setSketch(openingSketch(doc, to));
    }
  };

  const release = (event: ReactPointerEvent, cancelled: boolean) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    const current = gesture.current;
    const from = press.current;
    if (!current || !from) return;
    gesture.current = null;
    press.current = null;
    cancelAnimationFrame(frame.current);
    if (cancelled) {
      cancelLive();
      setSketch(NOTHING);
      return;
    }
    if (from.moved) current.move(toPlan(event), event.nativeEvent);
    setSketch((now) => (now.outline && !now.closed ? now : NOTHING));
    current.end?.(from.moved);
  };

  // React listens to the wheel passively: the page would scroll too.
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const by = Math.exp(clamp(event.deltaY, -120, 120) * 0.0018);
      const scale = clamp(view.current.scale * by, MIN_SCALE, MAX_SCALE);
      const box = element.getBoundingClientRect();
      const now = view.current;
      const dx = event.clientX - box.left - box.width / 2;
      const dy = event.clientY - box.top - box.height / 2;
      const next = {
        x: now.x + dx * (now.scale - scale),
        y: now.y + dy * (now.scale - scale),
        scale,
      };
      view.current = next;
      setViewport(next);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [svg]);

  // A sketch belongs to its tool.
  const [lastTool, setLastTool] = useState(tool);
  if (lastTool !== tool) {
    setLastTool(tool);
    setSketch(NOTHING);
  }

  return {
    sketch,
    /** Gives up what is being dragged or drawn. False if nothing was. */
    cancel: (): boolean => {
      const busy = gesture.current !== null || !!sketch.outline;
      if (gesture.current && !gesture.current.pan) cancelLive();
      gesture.current = null;
      setSketch(NOTHING);
      return busy;
    },
    finishOutline: () => {
      if (sketch.outline && sketch.outline.length > 2) {
        finishRoom(sketch.outline);
      }
    },
    removeLastCorner: () =>
      setSketch((now) => ({ ...now, outline: now.outline?.slice(0, -1) })),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: ReactPointerEvent) => release(event, false),
      onPointerCancel: (event: ReactPointerEvent) => release(event, true),
      onPointerLeave: () => {
        if (!gesture.current) {
          setSketch((now) => ({ guides: [], outline: now.outline }));
        }
      },
    },
  };
};
