import type { Item, PlanDocument, Point, Room } from '@/api/generated/model';

export type {
  Item,
  Opening,
  OpeningKind,
  PlanDocument,
  Point,
  Room,
  RoomType,
} from '@/api/generated/model';

/** What is selected on the plan. */
export type Selection =
  | { readonly kind: 'item'; readonly id: string }
  | { readonly kind: 'room'; readonly id: string }
  | { readonly kind: 'corner'; readonly roomId: string; readonly index: number }
  | {
      readonly kind: 'wall';
      readonly roomId: string;
      readonly index: number;
      /** Picked to type its length. */
      readonly typing?: boolean;
    }
  | { readonly kind: 'opening'; readonly roomId: string; readonly id: string };

export const uid = (): string => Math.random().toString(36).slice(2, 10);

export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const snapTo = (value: number, step = 5): number =>
  Math.round(value / step) * step;

export const turn = (degrees: number): number => ((degrees % 360) + 360) % 360;

export const roomById = (
  doc: PlanDocument,
  id: string | undefined,
): Room | undefined => doc.rooms.find((room) => room.id === id);

export const itemById = (
  doc: PlanDocument,
  id: string | undefined,
): Item | undefined => doc.items.find((item) => item.id === id);

export const samePoint = (a: Point, b: Point): boolean =>
  a.x === b.x && a.y === b.y;

/** The room a selection belongs to, an item aside. */
export const selectedRoomId = (selection: Selection | null): string | null => {
  if (!selection || selection.kind === 'item') return null;
  return selection.kind === 'room' ? selection.id : selection.roomId;
};
