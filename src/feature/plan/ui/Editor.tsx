import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';

import {
  deleteSelection,
  copyItem,
  nudgeItem,
  turnItem,
} from '../services/actions';
import {
  startAutosave,
  useSaveStatus,
  type Autosave,
  type SaveStatus,
} from '../services/autosave';
import {
  closePlan,
  keepLayout,
  openPlan,
  previewLayout,
  redo,
  rename,
  showPanel,
  undo,
  useEditor,
  type Panel,
} from '../services/editor';
import { downloadPlan } from '../services/files';
import { planApi } from '../services/plans';
import { AnalysisPanel } from './AnalysisPanel';
import { CatalogPanel } from './CatalogPanel';
import styles from './Editor.module.css';
import { PlanStage } from './PlanStage';
import { RoomsPanel } from './RoomsPanel';
import { SelectionPanel } from './SelectionPanel';
import { SettingsPanel } from './SettingsPanel';
import { Toolbar } from './Toolbar';

import type { Plan } from '@/api/generated/model';
import {
  BackIcon,
  Button,
  buttonClass,
  DownloadIcon,
  Menu,
  MenuItem,
  MoreIcon,
  RedoIcon,
  Tabs,
  TextInput,
  toast,
  UndoIcon,
} from '@/ui';

const Scene3D = lazy(async () => ({
  default: (await import('./Scene3D')).Scene3D,
}));

const STATUS: Readonly<Record<SaveStatus, string>> = {
  saved: 'Enregistré',
  waiting: 'Modifications en cours…',
  saving: 'Enregistrement…',
  failed: 'Hors ligne : vos modifications restent dans ce navigateur',
  'signed-out': 'Session expirée',
  conflict: 'Modifié ailleurs',
  deleted: 'Ce plan a été supprimé',
};

const useNarrow = () => {
  const query = '(max-width: 900px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return narrow;
};

/** Shortcuts, outside of the fields. */
const onShortcut = (event: KeyboardEvent) => {
  const { target } = event;
  if (event.defaultPrevented) return;
  const key = event.key.toLowerCase();
  if (target instanceof HTMLElement) {
    if (target.closest('[role="menu"], [role="alertdialog"]')) return;
    const field = target.closest('input, select, textarea');
    // In a field nothing was typed in, undoing is about the plan.
    const undoing =
      (event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y');
    const typing =
      field instanceof HTMLElement &&
      (field.dataset.edited !== undefined ||
        field.matches('[type="search"], textarea'));
    if (field && (!undoing || typing)) return;
  }
  const { selection, preview } = useEditor.getState();
  const itemId =
    selection?.kind === 'item' && preview === null ? selection.id : null;
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z') {
      if (event.shiftKey) redo();
      else undo();
    } else if (key === 'y') redo();
    else if (key === 'd' && itemId) copyItem(itemId);
    else return;
    event.preventDefault();
    return;
  }
  if (event.altKey || preview !== null) return;
  if (key === 'delete' || key === 'backspace') {
    if (deleteSelection()) event.preventDefault();
    return;
  }
  if (!itemId) return;
  const step = event.shiftKey ? 10 : 1;
  const moves: Record<string, readonly [number, number]> = {
    arrowleft: [-step, 0],
    arrowright: [step, 0],
    arrowup: [0, -step],
    arrowdown: [0, step],
  };
  const move = moves[key];
  // Arrows also go through tabs and lists.
  const onPlan = !(target instanceof HTMLElement) || target === document.body;
  if (key === 'r') turnItem(itemId, event.shiftKey ? -90 : 90);
  else if (move && onPlan) nudgeItem(itemId, ...move);
  else return;
  event.preventDefault();
};

const Conflict = ({ settle }: { readonly settle: Autosave['settle'] }) => {
  const status = useSaveStatus((state) => state.status);
  const [busy, setBusy] = useState(false);
  if (status === 'signed-out') {
    return (
      <div className={styles.banner} role="alert">
        <span>
          Votre session a expiré. Vos modifications restent dans ce navigateur
          et partiront après la connexion.
        </span>
        {/* oxlint-disable-next-line react/no-unknown-property -- plain link */}
        <a className={buttonClass()} href="/api/auth/login">
          Se reconnecter
        </a>
      </div>
    );
  }
  if (status !== 'conflict') return null;
  const keep = async (version: 'server' | 'mine') => {
    setBusy(true);
    try {
      await settle(version);
    } catch {
      toast('Le serveur ne répond pas. Réessayez dans un instant.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.banner} role="alert">
      <span>
        Ce plan a été modifié sur un autre appareil. Quelle version garder ?
      </span>
      <Button disabled={busy} onClick={() => void keep('server')}>
        Celle de l’autre appareil
      </Button>
      <Button disabled={busy} onClick={() => void keep('mine')}>
        Celle-ci
      </Button>
    </div>
  );
};

const Preview = () => {
  const preview = useEditor((state) => state.preview);
  const layouts = useEditor((state) => state.layouts);
  const proposal = preview === null ? undefined : layouts?.proposals[preview];
  if (!proposal || !layouts) return null;
  return (
    <div className={styles.banner}>
      <span>
        Proposition {preview! + 1} : note {proposal.score}, contre{' '}
        {layouts.current} maintenant
      </span>
      <Button
        onClick={() => {
          keepLayout();
          toast('Nouvelle disposition appliquée', {
            label: 'Annuler',
            run: undo,
          });
        }}
      >
        Garder
      </Button>
      <Button onClick={() => previewLayout(null)}>Revenir à la mienne</Button>
    </div>
  );
};

const Header = () => {
  const name = useEditor((state) => state.name);
  const canUndo = useEditor((state) => state.past.length > 0);
  const canRedo = useEditor((state) => state.future.length > 0);
  const status = useSaveStatus((state) => state.status);
  return (
    <header className={styles.header}>
      <Link
        to="/"
        className={buttonClass({ variant: 'quiet', icon: true })}
        aria-label="Tous les plans"
        title="Tous les plans"
      >
        <BackIcon />
      </Link>
      <h1 className={styles.name}>
        <TextInput
          aria-label="Nom du plan"
          value={name}
          maxLength={80}
          onChange={rename}
        />
      </h1>
      <span
        className={styles.status}
        data-problem={!['saved', 'waiting', 'saving'].includes(status)}
        aria-live="polite"
      >
        {STATUS[status]}
      </span>
      <div className={styles.tools}>
        <Button
          icon
          variant="quiet"
          aria-label="Annuler (Ctrl+Z)"
          disabled={!canUndo}
          onClick={undo}
        >
          <UndoIcon />
        </Button>
        <Button
          icon
          variant="quiet"
          aria-label="Rétablir (Ctrl+Y)"
          disabled={!canRedo}
          onClick={redo}
        >
          <RedoIcon />
        </Button>
        <Menu label="Plus d’actions" trigger={<MoreIcon />} variant="quiet">
          <MenuItem
            icon={<DownloadIcon />}
            onClick={() => {
              const state = useEditor.getState();
              downloadPlan(state.name, state.doc);
            }}
          >
            Exporter le plan
          </MenuItem>
        </Menu>
      </div>
    </header>
  );
};

const CONTENT: Readonly<
  Record<Panel, { readonly label: string; readonly content: React.ReactNode }>
> = {
  items: { label: 'Meubles', content: <CatalogPanel /> },
  rooms: { label: 'Pièces', content: <RoomsPanel /> },
  settings: { label: 'Réglages', content: <SettingsPanel /> },
  selection: { label: 'Sélection', content: <SelectionPanel /> },
  analysis: { label: 'Analyse', content: <AnalysisPanel /> },
};

const tabsOf = <T extends Panel>(panels: ReadonlyArray<T>) =>
  panels.map((value) => ({ value, ...CONTENT[value] }));

const LEFT = tabsOf(['items', 'rooms', 'settings']);
const RIGHT = tabsOf(['selection', 'analysis']);
const ALL = tabsOf(['items', 'rooms', 'selection', 'analysis', 'settings']);

/** Of the plan on screen: there is only one at a time. */
let autosave: Autosave | null = null;
const settle: Autosave['settle'] = async (keep) => autosave?.settle(keep);

export const Editor = ({ plan }: { readonly plan: Plan }) => {
  const ready = useEditor((state) => state.planId === plan.id);
  const narrow = useNarrow();
  const view = useEditor((state) => state.view);
  const left = useEditor((state) => state.left);
  const right = useEditor((state) => state.right);
  const panel = useEditor((state) => state.panel);

  useEffect(() => {
    openPlan(plan.id, plan.name, plan.document);
    const current = startAutosave(plan, planApi);
    autosave = current;
    const onLeave = (event: BeforeUnloadEvent) => {
      if (!current.hasUnsaved()) return;
      void current.save();
      event.preventDefault();
    };
    const onReturn = () => {
      if (document.visibilityState === 'visible') {
        // Offline: the plan on screen is still good.
        current.refresh().catch(() => {});
      } else {
        void current.save();
      }
    };
    window.addEventListener('beforeunload', onLeave);
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('keydown', onShortcut);
    return () => {
      current.stop();
      closePlan();
      window.removeEventListener('beforeunload', onLeave);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('keydown', onShortcut);
    };
  }, [plan]);

  if (!ready) return null;
  const stage = (
    <section className={styles.stage} aria-label="Plan">
      <Toolbar />
      <div className={styles.views} data-view={view}>
        {view !== '3d' && <PlanStage />}
        {view !== 'plan' && (
          <Suspense
            fallback={<p className={styles.loading}>Chargement de la 3D…</p>}
          >
            <Scene3D />
          </Suspense>
        )}
      </div>
      <div className={styles.banners}>
        <Conflict settle={settle} />
        <Preview />
      </div>
    </section>
  );

  return (
    <div className={styles.editor}>
      <Header />
      {narrow ? (
        <main className={styles.narrow}>
          {stage}
          <aside className={styles.panel} aria-label="Réglages">
            <Tabs
              label="Panneaux"
              value={panel}
              onChange={showPanel}
              tabs={ALL}
            />
          </aside>
        </main>
      ) : (
        <main className={styles.wide}>
          <aside className={styles.panel} aria-label="Meubles et pièces">
            <Tabs
              label="Meubles et pièces"
              value={left}
              onChange={showPanel}
              tabs={LEFT}
            />
          </aside>
          {stage}
          <aside className={styles.panel} aria-label="Sélection et analyse">
            <Tabs
              label="Sélection et analyse"
              value={right}
              onChange={showPanel}
              tabs={RIGHT}
            />
          </aside>
        </main>
      )}
    </div>
  );
};
