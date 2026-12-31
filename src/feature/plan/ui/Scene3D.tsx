import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { select, shownDoc, useEditor } from '../services/editor';
import { currentRoom } from './CatalogPanel';
import { createScene, type PlanScene } from './scene';
import styles from './Scene3D.module.css';

import { Button } from '@/ui';

const useDark = () => {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return dark;
};

const hasWebGL = () => {
  const context = document.createElement('canvas').getContext('webgl2');
  context?.getExtension('WEBGL_lose_context')?.loseContext();
  return context !== null;
};

export const Scene3D = () => {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<PlanScene | null>(null);
  const [failed] = useState(() => !hasWebGL());
  const [cut, setCut] = useState(true);
  const dark = useDark();
  const doc = useEditor(shownDoc);
  const itemId = useEditor(({ selection }) =>
    selection?.kind === 'item' ? selection.id : null,
  );
  const update = useEffectEvent((to: PlanScene) =>
    to.update({ doc, itemId, cut, dark }),
  );

  useEffect(() => {
    if (failed || !host.current) return;
    const next = createScene(host.current, (id) =>
      select(id ? { kind: 'item', id } : null),
    );
    scene.current = next;
    update(next);
    next.look('orbit');
    return () => {
      scene.current = null;
      next.dispose();
    };
  }, [failed]);

  useEffect(() => {
    scene.current?.update({ doc, itemId, cut, dark });
  }, [doc, itemId, cut, dark]);

  const inside = () => {
    setCut(false);
    scene.current?.look('inside', currentRoom(useEditor.getState()));
  };

  return (
    <div className={styles.view}>
      <div ref={host} className={styles.host} />
      {failed ? (
        <p className={styles.failed}>
          La 3D ne marche pas sur cet appareil : son navigateur n’a pas WebGL.
          Le plan reste utilisable.
        </p>
      ) : (
        <div className={styles.controls}>
          <Button
            onClick={() => {
              setCut(true);
              scene.current?.look('orbit');
            }}
          >
            Perspective
          </Button>
          <Button onClick={() => scene.current?.look('top')}>Dessus</Button>
          <Button onClick={inside}>Dans la pièce</Button>
          <Button aria-pressed={cut} onClick={() => setCut(!cut)}>
            Murs coupés
          </Button>
        </div>
      )}
    </div>
  );
};
