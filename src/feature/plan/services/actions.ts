import { addItem, moveItem, removeItem, removeOpening } from '../model/edit';
import { itemById, turn, uid } from '../model/types';
import { edit, select, undo, useEditor } from './editor';

import { toast } from '@/ui';

export const copyItem = (id: string) => {
  const item = itemById(useEditor.getState().doc, id);
  if (!item) return;
  const copy = { ...item, id: uid(), x: item.x + 20, y: item.y + 20 };
  edit((doc) => addItem(doc, copy));
  select({ kind: 'item', id: copy.id }, true);
};

export const deleteItem = (id: string) => {
  const item = itemById(useEditor.getState().doc, id);
  if (!item) return;
  edit((doc) => removeItem(doc, id));
  toast(`${item.name} : supprimé`, { label: 'Annuler', run: undo });
};

/** Deletes what is selected, when that can be done without a doubt. */
export const deleteSelection = (): boolean => {
  const { selection } = useEditor.getState();
  if (selection?.kind === 'item') {
    deleteItem(selection.id);
    return true;
  }
  if (selection?.kind === 'opening') {
    const { roomId, id } = selection;
    edit((doc) => removeOpening(doc, roomId, id));
    select({ kind: 'room', id: roomId }, true);
    return true;
  }
  return false;
};

export const turnItem = (id: string, by: number) =>
  edit((doc) => {
    const item = itemById(doc, id);
    return item
      ? moveItem(doc, id, { rotation: turn(item.rotation + by) })
      : doc;
  });

export const nudgeItem = (id: string, dx: number, dy: number) =>
  edit((doc) => {
    const item = itemById(doc, id);
    return item ? moveItem(doc, id, { x: item.x + dx, y: item.y + dy }) : doc;
  });
