import { useEffect, useRef } from 'react';

import { OPENING_KINDS, traitsOf } from '../model/catalog';
import {
  insertCorner,
  moveCorner,
  moveItem,
  moveRoom,
  putOpening,
  removeCorner,
  removeOpening,
  removeRoom,
  replaceRoom,
  setWallLength,
  updateItem,
} from '../model/edit';
import { squareMetres } from '../model/format';
import {
  itemsIn,
  readsForward,
  roomAt,
  shapeOf,
  sideOf,
  type Edge,
} from '../model/geometry';
import {
  clamp,
  itemById,
  roomById,
  selectedRoomId,
  turn,
  type Item,
  type Opening,
  type OpeningKind,
  type PlanDocument,
  type Room,
  type Selection,
} from '../model/types';
import { sillOf, topOf } from '../model/walls';
import { copyItem, deleteItem } from '../services/actions';
import { edit, select, shownDoc, undo, useEditor } from '../services/editor';
import styles from './Panel.module.css';
import { ROOM_OPTIONS } from './RoomsPanel';

import {
  Button,
  CheckField,
  ColorInput,
  CopyIcon,
  FieldRow,
  NumberField,
  NumberInput,
  SelectField,
  SplitIcon,
  TextInput,
  toast,
  TrashIcon,
  TurnLeftIcon,
  TurnRightIcon,
} from '@/ui';

/* ---- furniture ---- */

const ItemForm = ({
  item,
  doc,
}: {
  readonly item: Item;
  readonly doc: PlanDocument;
}) => {
  const set = (change: Partial<Item>) =>
    edit((now) => updateItem(now, item.id, change));
  const move = (place: Partial<Pick<Item, 'x' | 'y' | 'rotation'>>) =>
    edit((now) => moveItem(now, item.id, place));
  const room = roomAt(doc, item.x, item.y);
  return (
    <>
      <section className={styles.section}>
        <div className={styles.title}>
          <TextInput
            aria-label="Nom du meuble"
            value={item.name}
            maxLength={80}
            onChange={(name) => set({ name })}
          />
          <p className={styles.note}>
            {traitsOf(item).name}, {room ? room.name : 'hors des pièces'}
          </p>
        </div>
      </section>
      <section className={styles.section}>
        <h3>Dimensions (cm)</h3>
        <FieldRow>
          <NumberField
            label="Largeur"
            value={item.width}
            min={1}
            max={1000}
            onChange={(width) => set({ width })}
          />
          <NumberField
            label="Profondeur"
            value={item.depth}
            min={1}
            max={1000}
            onChange={(depth) => set({ depth })}
          />
          <NumberField
            label="Hauteur"
            value={item.height}
            min={1}
            max={1000}
            onChange={(height) => set({ height })}
          />
        </FieldRow>
      </section>
      <section className={styles.section}>
        <h3>Position</h3>
        <div className={styles.stack}>
          <FieldRow>
            <NumberField
              label="X (cm)"
              value={item.x}
              onChange={(x) => move({ x })}
            />
            <NumberField
              label="Y (cm)"
              value={item.y}
              onChange={(y) => move({ y })}
            />
            <NumberField
              label="Rotation (°)"
              value={item.rotation}
              step={15}
              onChange={(rotation) => move({ rotation: turn(rotation) })}
            />
          </FieldRow>
          <div className={styles.actions}>
            <Button
              icon
              aria-label="Pivoter à gauche"
              onClick={() => move({ rotation: turn(item.rotation - 90) })}
            >
              <TurnLeftIcon />
            </Button>
            <Button
              icon
              aria-label="Pivoter à droite"
              onClick={() => move({ rotation: turn(item.rotation + 90) })}
            >
              <TurnRightIcon />
            </Button>
            <ColorInput
              label="Couleur"
              value={item.color}
              onChange={(color) => set({ color })}
            />
          </div>
          <CheckField
            label="Fixe : les propositions ne le déplacent pas"
            checked={item.fixed}
            onChange={(fixed) => set({ fixed })}
          />
        </div>
      </section>
      <section className={styles.section}>
        <div className={styles.actions}>
          <Button onClick={() => copyItem(item.id)}>
            <CopyIcon />
            Dupliquer
          </Button>
          <Button variant="danger" onClick={() => deleteItem(item.id)}>
            <TrashIcon />
            Supprimer
          </Button>
        </div>
      </section>
    </>
  );
};

/* ---- walls ---- */

/** "Mur du haut", numbered when a room has several on that side. */
const wallNames = (edges: ReadonlyArray<Edge>): Array<string> => {
  const names = {
    haut: 'Mur du haut',
    bas: 'Mur du bas',
    gauche: 'Mur de gauche',
    droite: 'Mur de droite',
  };
  const sides = edges.map(sideOf);
  return sides.map((side, i) => {
    const same = sides.filter((other) => other === side).length;
    const rank = sides.slice(0, i + 1).filter((other) => other === side).length;
    return same > 1 ? `${names[side]} ${rank}` : names[side];
  });
};

const Walls = ({
  room,
  selection,
}: {
  readonly room: Room;
  readonly selection: Selection;
}) => {
  const list = useRef<HTMLUListElement>(null);
  const linked = useEditor((state) => state.linked);
  const { edges } = shapeOf(room);
  const names = wallNames(edges);
  const selected = selection.kind === 'wall' ? selection.index : null;

  // A length touched on the plan can be typed at once.
  const typing = selection.kind === 'wall' && selection.typing;
  useEffect(() => {
    if (selected === null) return;
    const row = list.current?.children[selected];
    row?.scrollIntoView({ block: 'nearest' });
    if (typing && window.matchMedia('(pointer: fine)').matches) {
      row?.querySelector('input')?.focus();
    }
  }, [selected, typing, room.id]);

  return (
    <section className={styles.section}>
      <h3>Longueur des murs (cm)</h3>
      <ul ref={list} className={styles.walls}>
        {edges.map((edge) => (
          <li
            key={edge.index}
            className={styles.wallRow}
            data-selected={edge.index === selected}
          >
            <span>{names[edge.index]}</span>
            <NumberInput
              aria-label={names[edge.index]}
              value={edge.length}
              min={5}
              max={5000}
              onChange={(length) =>
                edit((doc) => {
                  const next = setWallLength(
                    doc,
                    room.id,
                    edge.index,
                    length,
                    linked,
                  );
                  if (next === doc) {
                    toast('Cette longueur ferait se croiser des murs');
                  }
                  return next;
                })
              }
            />
            <Button
              icon
              variant="quiet"
              aria-label={`Couper en deux : ${names[edge.index]}`}
              disabled={edge.length < 20}
              onClick={() => {
                edit((doc) =>
                  replaceRoom(doc, room.id, (now) =>
                    insertCorner(now, edge.index),
                  ),
                );
                select({
                  kind: 'corner',
                  roomId: room.id,
                  index: edge.index + 1,
                });
              }}
            >
              <SplitIcon />
            </Button>
          </li>
        ))}
      </ul>
      <p className={styles.note} style={{ marginTop: 6 }}>
        Pour un décroché, coupez un mur en deux puis tirez une moitié sur le
        plan.
      </p>
    </section>
  );
};

const Corner = ({
  room,
  index,
}: {
  readonly room: Room;
  readonly index: number;
}) => {
  const linked = useEditor((state) => state.linked);
  const point = room.points[index];
  if (!point) return null;
  const move = (to: Partial<typeof point>) =>
    edit((doc) => moveCorner(doc, room.id, index, { ...point, ...to }, linked));
  return (
    <section className={styles.section}>
      <h3>Coin choisi</h3>
      <div className={styles.stack}>
        <FieldRow>
          <NumberField
            label="X (cm)"
            value={point.x}
            onChange={(x) => move({ x })}
          />
          <NumberField
            label="Y (cm)"
            value={point.y}
            onChange={(y) => move({ y })}
          />
        </FieldRow>
        <Button
          disabled={room.points.length <= 3}
          onClick={() => {
            edit((doc) =>
              replaceRoom(doc, room.id, (now) => removeCorner(now, index)),
            );
            select({ kind: 'room', id: room.id });
          }}
        >
          <TrashIcon />
          Supprimer ce coin
        </Button>
      </div>
    </section>
  );
};

/* ---- openings ---- */

const KINDS = Object.entries(OPENING_KINDS) as Array<[OpeningKind, string]>;

const OpeningForm = ({
  room,
  opening,
}: {
  readonly room: Room;
  readonly opening: Opening;
}) => {
  const { edges } = shapeOf(room);
  const edge = edges[opening.edge]!;
  const names = wallNames(edges);
  const set = (change: Partial<Opening>) =>
    edit((doc) => putOpening(doc, room.id, { ...opening, ...change }));
  // Walls go around the room: people measure from the left or from the top.
  const forward = readsForward(edge);
  const flat = Math.abs(edge.u.x) >= Math.abs(edge.u.y);
  const fromStart = (value: number) =>
    forward ? value : edge.length - value - opening.width;
  const [before, after] = flat ? ['gauche', 'droite'] : ['haut', 'bas'];
  const first = forward ? 'start' : 'end';
  return (
    <section className={styles.section}>
      <h2>{OPENING_KINDS[opening.kind]}</h2>
      <div className={styles.stack}>
        <FieldRow>
          <SelectField
            label="Type"
            value={opening.kind}
            options={KINDS}
            onChange={(kind) =>
              set({ kind, sill: undefined, height: undefined })
            }
          />
          <SelectField
            label="Mur"
            value={String(opening.edge)}
            options={names.map((name, i) => [String(i), name])}
            onChange={(value) => set({ edge: Number(value) })}
          />
        </FieldRow>
        <FieldRow>
          <NumberField
            label={flat ? 'Depuis la gauche' : 'Depuis le haut'}
            value={fromStart(opening.offset)}
            min={0}
            onChange={(value) =>
              set({
                offset: clamp(
                  fromStart(value),
                  0,
                  Math.max(0, edge.length - opening.width),
                ),
              })
            }
          />
          <NumberField
            label="Largeur"
            value={opening.width}
            min={30}
            max={Math.max(30, edge.length)}
            onChange={(width) =>
              // The end that is measured from stays in place.
              set({
                width,
                offset: forward
                  ? opening.offset
                  : opening.offset + opening.width - width,
              })
            }
          />
        </FieldRow>
        {opening.kind === 'door' && (
          <FieldRow>
            <SelectField
              label="S’ouvre"
              value={opening.inward ? 'in' : 'out'}
              options={[
                ['in', 'Dans la pièce'],
                ['out', 'Autre côté'],
              ]}
              onChange={(value) => set({ inward: value === 'in' })}
            />
            <SelectField
              label="Charnière"
              value={opening.hinge === first ? 'before' : 'after'}
              options={[
                ['before', `Côté ${before}`],
                ['after', `Côté ${after}`],
              ]}
              onChange={(value) =>
                set({
                  hinge: (value === 'before') === forward ? 'start' : 'end',
                })
              }
            />
          </FieldRow>
        )}
        {opening.kind === 'window' && (
          <FieldRow>
            <NumberField
              label="Allège"
              value={sillOf(opening)}
              min={0}
              max={300}
              onChange={(sill) => set({ sill })}
            />
            <NumberField
              label="Hauteur"
              value={topOf(opening) - sillOf(opening)}
              min={10}
              max={400}
              onChange={(height) => set({ height })}
            />
          </FieldRow>
        )}
        <div className={styles.actions}>
          <Button
            variant="danger"
            onClick={() => {
              edit((doc) => removeOpening(doc, room.id, opening.id));
              select({ kind: 'room', id: room.id });
            }}
          >
            <TrashIcon />
            Supprimer
          </Button>
          <Button onClick={() => select({ kind: 'room', id: room.id })}>
            Voir la pièce
          </Button>
        </div>
      </div>
    </section>
  );
};

/* ---- rooms ---- */

const RoomForm = ({
  room,
  doc,
  selection,
}: {
  readonly room: Room;
  readonly doc: PlanDocument;
  readonly selection: Selection;
}) => {
  const { area, box, edges } = shapeOf(room);
  const names = wallNames(edges);
  const items = itemsIn(doc, room);
  const set = (change: Partial<Room>) =>
    edit((now) => replaceRoom(now, room.id, (old) => ({ ...old, ...change })));
  const remove = () => {
    edit((now) => removeRoom(now, room.id));
    toast(
      items.length > 0
        ? `${room.name} supprimée avec ses meubles`
        : `${room.name} supprimée`,
      { label: 'Annuler', run: undo },
    );
  };
  return (
    <>
      <section className={styles.section}>
        <div className={styles.title}>
          <TextInput
            aria-label="Nom de la pièce"
            value={room.name}
            maxLength={60}
            onChange={(name) => set({ name })}
          />
          <p className={styles.note}>{squareMetres(area)}</p>
        </div>
      </section>
      {selection.kind === 'corner' && (
        <Corner room={room} index={selection.index} />
      )}
      <Walls room={room} selection={selection} />
      <section className={styles.section}>
        <h3>Portes et fenêtres</h3>
        {room.openings.length > 0 ? (
          <ul className={styles.list}>
            {room.openings.map(({ id, kind, edge, width }) => (
              <li key={id}>
                <button
                  type="button"
                  className={styles.entry}
                  onClick={() =>
                    select({ kind: 'opening', roomId: room.id, id })
                  }
                >
                  <span>
                    {OPENING_KINDS[kind]}, {names[edge]?.toLowerCase()}
                  </span>
                  <span>{Math.round(width)} cm</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.note}>
            Aucune. Choisissez une porte ou une fenêtre au-dessus du plan, puis
            touchez un mur.
          </p>
        )}
      </section>
      <section className={styles.section}>
        <h3>Pièce</h3>
        <div className={styles.stack}>
          <SelectField
            label="Type"
            value={room.type}
            options={ROOM_OPTIONS}
            onChange={(type) => set({ type })}
          />
          <FieldRow>
            <NumberField
              label="Position X (cm)"
              value={box.x0}
              onChange={(x) =>
                edit((now) => moveRoom(now, room.id, { x: x - box.x0, y: 0 }))
              }
            />
            <NumberField
              label="Position Y (cm)"
              value={box.y0}
              onChange={(y) =>
                edit((now) => moveRoom(now, room.id, { x: 0, y: y - box.y0 }))
              }
            />
          </FieldRow>
        </div>
      </section>
      {items.length > 0 && (
        <section className={styles.section}>
          <h3>Meubles</h3>
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={styles.entry}
                  onClick={() => select({ kind: 'item', id: item.id })}
                >
                  <span>{item.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={styles.section}>
        <Button variant="danger" onClick={remove}>
          <TrashIcon />
          Supprimer la pièce
        </Button>
      </section>
    </>
  );
};

export const SelectionPanel = () => {
  const doc = useEditor(shownDoc);
  const selection = useEditor((state) => state.selection);
  const roomId = selectedRoomId(selection);
  const room = roomId ? roomById(doc, roomId) : undefined;
  const item =
    selection?.kind === 'item' ? itemById(doc, selection.id) : undefined;

  if (item) return <ItemForm key={item.id} item={item} doc={doc} />;
  if (room && selection) {
    const opening =
      selection.kind === 'opening'
        ? room.openings.find(({ id }) => id === selection.id)
        : undefined;
    return opening ? (
      <OpeningForm key={opening.id} room={room} opening={opening} />
    ) : (
      <RoomForm key={room.id} room={room} doc={doc} selection={selection} />
    );
  }
  return (
    <p className={styles.note}>
      Touchez un meuble, une pièce ou une fenêtre du plan pour voir ses
      réglages.
    </p>
  );
};
