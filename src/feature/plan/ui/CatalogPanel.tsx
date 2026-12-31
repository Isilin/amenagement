import { useDeferredValue, useState } from 'react';

import { CATALOG } from '../model/catalog';
import { addItem } from '../model/edit';
import { roomAt } from '../model/geometry';
import { placeNewItem } from '../model/placement';
import { itemById, roomById, selectedRoomId } from '../model/types';
import type { Item, Room } from '../model/types';
import { edit, select, useEditor, type EditorState } from '../services/editor';
import { FurnitureThumbnail } from './FurnitureSymbol';
import styles from './Panel.module.css';
import field from '@/ui/Field.module.css';

import { Button, Field, FieldRow, NumberField, TextInput, toast } from '@/ui';

/** Where new furniture goes: the selected room, else the one in view. */
export const currentRoom = ({
  doc,
  selection,
  viewport,
}: EditorState): Room | undefined => {
  const id = selectedRoomId(selection);
  if (id) return roomById(doc, id);
  const item =
    selection?.kind === 'item' ? itemById(doc, selection.id) : undefined;
  return (
    (item && roomAt(doc, item.x, item.y)) ??
    (viewport && roomAt(doc, viewport.x, viewport.y)) ??
    doc.rooms[0]
  );
};

const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const GROUPS = [...new Set(CATALOG.map(({ category }) => category))];

const add = (type: string, more: Partial<Item> = {}) => {
  const state = useEditor.getState();
  const room = currentRoom(state);
  if (!room) {
    toast('Dessinez d’abord une pièce');
    return;
  }
  const item = placeNewItem(state.doc, room, type, more);
  edit((doc) => addItem(doc, item));
  select({ kind: 'item', id: item.id }, true);
  toast(`${item.name} : ajouté dans ${room.name}`);
};

const Custom = () => {
  const [name, setName] = useState('Meuble');
  const [size, setSize] = useState({ width: 80, depth: 50, height: 80 });
  const change = (key: keyof typeof size) => (value: number) =>
    setSize((now) => ({ ...now, [key]: value }));
  return (
    <section className={styles.section}>
      <h3>Meuble sur mesure</h3>
      <div className={styles.stack}>
        <Field label="Nom">
          {(id) => (
            <TextInput id={id} value={name} maxLength={60} onChange={setName} />
          )}
        </Field>
        <FieldRow>
          <NumberField
            label="Largeur"
            value={size.width}
            min={5}
            max={1000}
            onChange={change('width')}
          />
          <NumberField
            label="Profondeur"
            value={size.depth}
            min={5}
            max={1000}
            onChange={change('depth')}
          />
          <NumberField
            label="Hauteur"
            value={size.height}
            min={1}
            max={400}
            onChange={change('height')}
          />
        </FieldRow>
        <Button onClick={() => add('box', { name, ...size })}>
          Ajouter ce meuble
        </Button>
      </div>
    </section>
  );
};

export const CatalogPanel = () => {
  const [search, setSearch] = useState('');
  const words = fold(useDeferredValue(search)).split(/\s+/).filter(Boolean);
  const room = useEditor((state) => currentRoom(state)?.name);
  const found = CATALOG.filter(({ name, category }) => {
    const text = fold(`${name} ${category}`);
    return words.every((word) => text.includes(word));
  });

  return (
    <>
      <section className={styles.section}>
        <Field label="Chercher un meuble">
          {(id) => (
            <input
              id={id}
              type="search"
              className={field.input}
              placeholder="canapé, lit, table…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </Field>
        <p className={styles.note} style={{ marginTop: 8 }}>
          {room ? (
            <>
              Ajout dans : <b>{room}</b>, à la meilleure place libre. Dimensions
              en centimètres.
            </>
          ) : (
            'Dessinez une pièce pour y placer des meubles.'
          )}
        </p>
      </section>
      {GROUPS.map((group) => {
        const entries = found.filter(({ category }) => category === group);
        if (entries.length === 0) return null;
        return (
          <section key={group} className={styles.section}>
            <h3>{group}</h3>
            <div className={styles.catalog}>
              {entries.map(({ type, name, width, depth }) => (
                <button
                  key={type}
                  type="button"
                  className={styles.product}
                  onClick={() => add(type)}
                >
                  <FurnitureThumbnail type={type} width={width} depth={depth} />
                  <span>
                    {name}
                    <small>
                      {width} × {depth}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      {found.length === 0 && (
        <section className={styles.section}>
          <p>
            Aucun meuble pour « {search} ». Créez-le à ses dimensions
            ci-dessous.
          </p>
        </section>
      )}
      <Custom />
    </>
  );
};
