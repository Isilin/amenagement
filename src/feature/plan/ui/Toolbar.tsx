import type { ReactNode } from 'react';

import {
  setTool,
  setView,
  toggleOverlay,
  useEditor,
  type Overlay,
  type Tool,
  type View,
} from '../services/editor';
import styles from './Toolbar.module.css';

import {
  DoorIcon,
  FrenchIcon,
  LayersIcon,
  Menu,
  MenuCheck,
  OutlineIcon,
  PassageIcon,
  RoomIcon,
  SelectIcon,
  WindowIcon,
} from '@/ui';

const TOOLS: ReadonlyArray<
  readonly [tool: Tool, label: string, icon: ReactNode]
> = [
  ['select', 'Sélection', <SelectIcon key="i" />],
  ['room', 'Pièce', <RoomIcon key="i" />],
  ['outline', 'Contour', <OutlineIcon key="i" />],
  ['door', 'Porte', <DoorIcon key="i" />],
  ['window', 'Fenêtre', <WindowIcon key="i" />],
  ['french', 'Porte-fenêtre', <FrenchIcon key="i" />],
  ['passage', 'Passage', <PassageIcon key="i" />],
];

const VIEWS: ReadonlyArray<readonly [View, string]> = [
  ['plan', 'Plan'],
  ['3d', '3D'],
  ['both', 'Les deux'],
];

const OVERLAYS: ReadonlyArray<readonly [Overlay, string]> = [
  ['measures', 'Cotes'],
  ['clearance', 'Dégagements'],
  ['paths', 'Trajets'],
  ['light', 'Lumière'],
  ['bagua', 'Bagua'],
];

export const Toolbar = () => {
  const tool = useEditor((state) => state.tool);
  const view = useEditor((state) => state.view);
  const overlays = useEditor((state) => state.overlays);
  return (
    <div className={styles.bar}>
      {view !== '3d' && (
        <fieldset className={styles.group} aria-label="Outils">
          {TOOLS.map(([value, label, icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tool === value}
              title={label}
              onClick={() => setTool(value)}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </fieldset>
      )}
      <div className={styles.end}>
        {view !== '3d' && (
          <Menu label="Calques" text="Calques" trigger={<LayersIcon />}>
            {OVERLAYS.map(([overlay, label]) => (
              <MenuCheck
                key={overlay}
                checked={overlays[overlay]}
                onChange={(shown) => toggleOverlay(overlay, shown)}
              >
                {label}
              </MenuCheck>
            ))}
          </Menu>
        )}
        <fieldset className={styles.group} aria-label="Vue">
          {VIEWS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              className={value === 'both' ? styles.wide : undefined}
              onClick={() => setView(value)}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>
    </div>
  );
};
