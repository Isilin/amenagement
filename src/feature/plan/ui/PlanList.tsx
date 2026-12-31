import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';

import { squareMetres } from '../model/format';
import { boxOf, signedArea } from '../model/geometry';
import { readPlanFile } from '../model/legacy';
import { samplePlan, starterPlan } from '../model/samples';
import type { PlanDocument, Point } from '../model/types';
import { downloadPlan } from '../services/files';
import { planApi, plansQuery, usePlanActions } from '../services/plans';
import { pathOf } from './drawing';
import styles from './PlanList.module.css';

import { ApiError } from '@/api/fetcher';
import { signOut } from '@/api/generated/auth/auth';
import type { PlanSummary } from '@/api/generated/model';
import {
  Button,
  ConfirmDialog,
  CopyIcon,
  DownloadIcon,
  Menu,
  MenuItem,
  MoreIcon,
  PlusIcon,
  toast,
  TrashIcon,
  UploadIcon,
} from '@/ui';

const Thumbnail = ({
  outline,
}: {
  readonly outline: ReadonlyArray<ReadonlyArray<Point>>;
}) => {
  if (outline.length === 0) return null;
  const { x0, y0, x1, y1 } = boxOf(outline.flat());
  const margin = Math.max(x1 - x0, y1 - y0) * 0.04;
  return (
    <svg
      viewBox={`${x0 - margin} ${y0 - margin} ${x1 - x0 + 2 * margin} ${y1 - y0 + 2 * margin}`}
      aria-hidden="true"
    >
      {outline.map((points, i) => (
        <path key={i} d={pathOf(points)} />
      ))}
    </svg>
  );
};

const ago = (date: string) => {
  const days = Math.round(
    (new Date(date).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) /
      86_400_000,
  );
  if (days > -7) {
    return new Intl.RelativeTimeFormat('fr', { numeric: 'auto' }).format(
      Math.min(0, days),
      'day',
    );
  }
  return `le ${new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`;
};

/** "Nouveau plan", then "Nouveau plan 2": two plans never look the same. */
const freeName = (plans: ReadonlyArray<PlanSummary>, wanted: string) => {
  const taken = new Set(plans.map(({ name }) => name));
  let name = wanted;
  for (let i = 2; taken.has(name); i++) name = `${wanted} ${i}`;
  return name;
};

const problem = () =>
  toast('Le serveur ne répond pas. Réessayez dans un instant.');

const Card = ({
  plan,
  onDelete,
}: {
  readonly plan: PlanSummary;
  readonly onDelete: () => void;
}) => {
  const { duplicate } = usePlanActions();
  const area = plan.outline.reduce(
    (sum, points) => sum + Math.abs(signedArea(points)) / 2,
    0,
  );
  const download = async () => {
    try {
      const { name, document } = await planApi.load(plan.id);
      downloadPlan(name, document);
    } catch {
      problem();
    }
  };
  return (
    <li className={styles.plan}>
      <Link to="/plans/$planId" params={{ planId: plan.id }}>
        <span className={styles.thumbnail}>
          <Thumbnail outline={plan.outline} />
        </span>
        <span className={styles.name}>{plan.name}</span>
        <span className={styles.details}>
          {squareMetres(area)}, {plan.itemCount}{' '}
          {plan.itemCount > 1 ? 'meubles' : 'meuble'}, modifié{' '}
          {ago(plan.updatedAt)}
        </span>
      </Link>
      <div className={styles.menu}>
        <Menu
          label={`Actions pour ${plan.name}`}
          trigger={<MoreIcon />}
          variant="quiet"
        >
          <MenuItem
            icon={<CopyIcon />}
            onClick={() => duplicate.mutate(plan.id, { onError: problem })}
          >
            Dupliquer
          </MenuItem>
          <MenuItem icon={<DownloadIcon />} onClick={() => void download()}>
            Exporter
          </MenuItem>
          <MenuItem icon={<TrashIcon />} danger onClick={onDelete}>
            Supprimer
          </MenuItem>
        </Menu>
      </div>
    </li>
  );
};

export const PlanList = ({ email }: { readonly email: string }) => {
  const { data: plans, isError, refetch } = useQuery(plansQuery);
  const { create, remove } = usePlanActions();
  const [deleting, setDeleting] = useState<PlanSummary | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const client = useQueryClient();

  const start = (name: string, document: PlanDocument) =>
    create.mutate(
      { name: freeName(plans ?? [], name), document },
      {
        onSuccess: ({ id }) =>
          navigate({ to: '/plans/$planId', params: { planId: id } }),
        onError: (error) => {
          if (error instanceof ApiError && error.status === 400) {
            toast('Ce fichier contient un plan que l’application ne lit pas.');
          } else problem();
        },
      },
    );
  const open = async (chosen: File | undefined) => {
    if (!chosen) return;
    const document = readPlanFile(await chosen.text());
    if (document) {
      start(
        chosen.name.replace(/\.[^.]*$/, '').slice(0, 70) || 'Plan',
        document,
      );
    } else {
      toast('Ce fichier n’est pas un plan exporté depuis l’application.');
    }
  };
  const leave = async () => {
    try {
      await signOut();
      client.clear();
      window.location.assign('/');
    } catch {
      problem();
    }
  };
  const busy = create.isPending;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1>Mes plans</h1>
        <div className={styles.account}>
          <span>{email}</span>
          <Button variant="quiet" onClick={() => void leave()}>
            Se déconnecter
          </Button>
        </div>
      </header>
      <main>
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => start('Nouveau plan', starterPlan())}
          >
            <PlusIcon />
            Nouveau plan
          </Button>
          <Button disabled={busy} onClick={() => file.current?.click()}>
            <UploadIcon />
            Importer un fichier
          </Button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            aria-label="Fichier du plan"
            onChange={(event) => {
              void open(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </div>
        {isError && (
          <div className={styles.empty} role="alert">
            <p>Vos plans n’ont pas pu être chargés.</p>
            <Button onClick={() => void refetch()}>Réessayer</Button>
          </div>
        )}
        {!plans && !isError && (
          <p className={styles.empty}>Chargement de vos plans…</p>
        )}
        {plans?.length === 0 && (
          <div className={styles.empty}>
            <p>
              Aucun plan pour l’instant. Commencez par une pièce vide, ou
              explorez un logement déjà meublé.
            </p>
            <Button
              disabled={busy}
              onClick={() => start('Exemple meublé', samplePlan())}
            >
              Ouvrir l’exemple
            </Button>
          </div>
        )}
        <ul className={styles.plans}>
          {plans?.map((plan) => (
            <Card
              key={plan.id}
              plan={plan}
              onDelete={() => setDeleting(plan)}
            />
          ))}
        </ul>
      </main>
      <ConfirmDialog
        open={deleting !== null}
        title={`Supprimer « ${deleting?.name ?? ''} » ?`}
        action="Supprimer"
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) remove.mutate(deleting.id, { onError: problem });
          setDeleting(null);
        }}
      >
        Le plan et ses meubles seront perdus. Exportez-le d’abord si vous voulez
        en garder une copie.
      </ConfirmDialog>
    </div>
  );
};
