import { useState } from 'react';

import { ROOM_TYPES } from '../model/catalog';
import { addRoom } from '../model/edit';
import { squareMetres } from '../model/format';
import { planBox, shapeOf } from '../model/geometry';
import { rectangle } from '../model/samples';
import { selectedRoomId } from '../model/types';
import type { RoomType } from '../model/types';
import {
  edit,
  select,
  setTool,
  setViewport,
  useEditor,
} from '../services/editor';
import styles from './Panel.module.css';

import {
  Button,
  FieldRow,
  NumberField,
  OutlineIcon,
  RoomIcon,
  SelectField,
} from '@/ui';

export const ROOM_OPTIONS = Object.entries(ROOM_TYPES) as Array<
  [RoomType, string]
>;

const Sized = () => {
  const [type, setType] = useState<RoomType>('chambre');
  const [width, setWidth] = useState(300);
  const [height, setHeight] = useState(320);
  const add = () => {
    const { doc } = useEditor.getState();
    const { x1, y0 } = planBox(doc);
    const [x, y] = doc.rooms.length > 0 ? [x1 + 40, y0] : [0, 0];
    const room = rectangle(ROOM_TYPES[type], type, x, y, width, height);
    edit((now) => addRoom(now, room));
    select({ kind: 'room', id: room.id }, true);
    setViewport(null);
  };
  return (
    <div className={styles.stack}>
      <SelectField
        label="Type"
        value={type}
        options={ROOM_OPTIONS}
        onChange={setType}
      />
      <FieldRow>
        <NumberField
          label="Largeur (cm)"
          value={width}
          min={50}
          max={3000}
          step={5}
          onChange={setWidth}
        />
        <NumberField
          label="Longueur (cm)"
          value={height}
          min={50}
          max={3000}
          step={5}
          onChange={setHeight}
        />
      </FieldRow>
      <Button onClick={add}>Ajouter à côté du plan</Button>
      <p className={styles.note}>
        Faites ensuite glisser son nom sur le plan : ses murs s’alignent sur
        ceux des pièces voisines.
      </p>
    </div>
  );
};

export const RoomsPanel = () => {
  const rooms = useEditor((state) => state.doc.rooms);
  const selected = useEditor((state) => selectedRoomId(state.selection));
  const sum = (outside: boolean) =>
    rooms.reduce(
      (total, room) =>
        (room.type === 'loggia') === outside
          ? total + shapeOf(room).area
          : total,
      0,
    );
  const outside = sum(true);

  return (
    <>
      <section className={styles.section}>
        <h3>Dessiner</h3>
        <div className={styles.stack}>
          <div className={styles.actions}>
            <Button onClick={() => setTool('room')}>
              <RoomIcon />
              Rectangle
            </Button>
            <Button onClick={() => setTool('outline')}>
              <OutlineIcon />
              Contour libre
            </Button>
          </div>
        </div>
      </section>
      {rooms.length > 0 && (
        <section className={styles.section}>
          <h3>Pièces</h3>
          <ul className={styles.list}>
            {rooms.map((room) => (
              <li key={room.id}>
                <button
                  type="button"
                  className={styles.entry}
                  aria-pressed={room.id === selected}
                  onClick={() => select({ kind: 'room', id: room.id }, true)}
                >
                  <span>{room.name}</span>
                  <span>{squareMetres(shapeOf(room).area)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className={styles.note} style={{ marginTop: 8 }}>
            Surface habitable : <b>{squareMetres(sum(false))}</b>
            {outside > 0 &&
              `, plus ${squareMetres(outside)} de loggia ou balcon`}
          </p>
        </section>
      )}
      <section className={styles.section}>
        <h3>Ajouter une pièce mesurée</h3>
        <Sized />
      </section>
    </>
  );
};
