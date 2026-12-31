import { directionName } from '../model/format';
import { turn } from '../model/types';
import { edit, setLinked, useEditor } from '../services/editor';
import styles from './Panel.module.css';

import { CheckField, FieldRow, NumberField, SelectField } from '@/ui';

const NORTH: ReadonlyArray<readonly [string, string]> = [
  ['0', 'En haut du plan'],
  ['45', 'En haut à droite'],
  ['90', 'À droite'],
  ['135', 'En bas à droite'],
  ['180', 'En bas'],
  ['225', 'En bas à gauche'],
  ['270', 'À gauche'],
  ['315', 'En haut à gauche'],
];

export const SettingsPanel = () => {
  const north = useEditor((state) => turn(state.doc.north));
  const ceiling = useEditor((state) => state.doc.ceiling);
  const linked = useEditor((state) => state.linked);
  const setNorth = (value: number) =>
    edit((doc) => ({ ...doc, north: turn(value) }));
  const known = NORTH.some(([value]) => Number(value) === north);

  return (
    <>
      <section className={styles.section}>
        <h3>Orientation</h3>
        <div className={styles.stack}>
          <FieldRow>
            <SelectField
              label="Le nord est"
              value={String(north)}
              options={
                known ? NORTH : [...NORTH, [String(north), 'Angle précis']]
              }
              onChange={(value) => setNorth(Number(value))}
            />
            <NumberField
              label="Angle (degrés)"
              value={north}
              min={0}
              max={360}
              onChange={setNorth}
            />
          </FieldRow>
          <p className={styles.note}>
            Le haut du plan regarde vers le {directionName(turn(-north))}. Cela
            sert à décrire la lumière de chaque fenêtre et à placer le soleil en
            3D.
          </p>
        </div>
      </section>
      <section className={styles.section}>
        <h3>Murs</h3>
        <div className={styles.stack}>
          <NumberField
            label="Hauteur sous plafond (cm)"
            value={ceiling}
            min={180}
            max={600}
            onChange={(value) => edit((doc) => ({ ...doc, ceiling: value }))}
          />
          <CheckField
            label="Déplacer ensemble les murs mitoyens"
            checked={linked}
            onChange={setLinked}
          />
        </div>
      </section>
    </>
  );
};
