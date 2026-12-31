import { useDeferredValue, useState } from 'react';

import {
  analyzePlan,
  CATEGORIES,
  type Category,
  type Issue,
  type RoomReport,
  type Severity,
} from '../model/analysis';
import { itemsIn } from '../model/geometry';
import type { Optimization } from '../model/optimize';
import { itemById, roomById } from '../model/types';
import type { PlanDocument, Room } from '../model/types';
import { previewLayout, select, shownDoc, useEditor } from '../services/editor';
import { useLayouts } from '../services/useLayouts';
import styles from './AnalysisPanel.module.css';
import { currentRoom } from './CatalogPanel';
import { pathOf, placeOf } from './drawing';
import drawing from './Drawing.module.css';
import { FurnitureSymbol } from './FurnitureSymbol';
import panel from './Panel.module.css';

import { Button, ChevronIcon, SelectField } from '@/ui';

const ORDER: Readonly<Record<Severity, number>> = {
  error: 0,
  warning: 1,
  tip: 2,
  good: 3,
  info: 4,
};
const SEVERITIES: Readonly<Record<Severity, string>> = {
  error: 'À corriger',
  warning: 'À améliorer',
  tip: 'Conseil',
  good: 'Bien',
  info: 'À savoir',
};

const levelOf = (score: number) => {
  if (score >= 80) return 'good';
  return score >= 60 ? 'fair' : 'poor';
};

const Bar = ({
  label,
  score,
}: {
  readonly label: string;
  readonly score: number;
}) => (
  <li className={styles.bar}>
    <span>{label}</span>
    <span className={styles.track} data-level={levelOf(score)}>
      <i style={{ width: `${score}%` }} />
    </span>
    <b>{score}</b>
  </li>
);

/* ---- layouts ---- */

const Miniature = ({
  doc,
  room,
  places,
}: {
  readonly doc: PlanDocument;
  readonly room: Room;
  readonly places: Optimization['proposals'][number]['places'];
}) => {
  const xs = room.points.map(({ x }) => x);
  const ys = room.points.map(({ y }) => y);
  const [x0, y0] = [Math.min(...xs) - 20, Math.min(...ys) - 20];
  const [x1, y1] = [Math.max(...xs) + 20, Math.max(...ys) + 20];
  return (
    <svg viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} aria-hidden="true">
      <path
        d={pathOf(room.points)}
        className={drawing.floor}
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
      {itemsIn(doc, room).map((item) => (
        <g key={item.id} transform={placeOf({ ...item, ...places[item.id] })}>
          <FurnitureSymbol
            type={item.type}
            width={item.width}
            depth={item.depth}
          />
        </g>
      ))}
    </svg>
  );
};

const difference = (score: number, current: number) => {
  if (score === current) return 'égal';
  return score > current ? `+${score - current}` : `−${current - score}`;
};

const Results = ({ layouts }: { readonly layouts: Optimization }) => {
  const doc = useEditor((state) => state.doc);
  const preview = useEditor((state) => state.preview);
  const room = roomById(doc, layouts.roomId);
  const { current, proposals } = layouts;
  if (!room) return null;
  if (proposals.length === 0) {
    return (
      <p className={panel.note}>
        Rien à réorganiser ici : les meubles de cette pièce sont fixes, ou elle
        est vide.
      </p>
    );
  }
  const better = proposals.some(({ score }) => score > current);
  return (
    <>
      <p className={panel.note}>
        {better
          ? `Note actuelle : ${current}. Touchez une proposition pour l’essayer sur le plan.`
          : `Votre disposition (${current}) est déjà au niveau des meilleures trouvées.`}
      </p>
      <div className={styles.proposals}>
        {proposals.map(({ score, places }, index) => (
          <button
            // oxlint-disable-next-line react/no-array-index-key -- fixed list
            key={index}
            type="button"
            className={styles.proposal}
            aria-pressed={index === preview}
            aria-label={`Proposition ${index + 1}, note ${score}`}
            onClick={() => previewLayout(index === preview ? null : index)}
          >
            <Miniature doc={doc} room={room} places={places} />
            <b>{score}</b>
            <span data-better={score > current}>
              {difference(score, current)}
            </span>
          </button>
        ))}
      </div>
    </>
  );
};

const Layouts = () => {
  const rooms = useEditor((state) => state.doc.rooms);
  const suggested = useEditor((state) => currentRoom(state)?.id);
  const layouts = useEditor((state) => state.layouts);
  const [chosen, setChosen] = useState<string | null>(null);
  const { progress, failed, start, stop } = useLayouts();
  const roomId =
    (chosen && rooms.some(({ id }) => id === chosen) ? chosen : suggested) ??
    '';
  return (
    <section className={panel.section}>
      <h3>Meilleures dispositions</h3>
      <div className={panel.stack}>
        <div className={styles.search}>
          <SelectField
            label="Pièce à réorganiser"
            value={roomId}
            options={rooms.map(({ id, name }) => [id, name])}
            onChange={setChosen}
          />
          {progress === null ? (
            <Button variant="primary" onClick={() => start(roomId)}>
              Proposer
            </Button>
          ) : (
            <Button onClick={stop}>Arrêter</Button>
          )}
        </div>
        {progress !== null && (
          <progress
            className={styles.progress}
            value={progress}
            aria-label="Recherche de dispositions"
          />
        )}
        {failed && (
          <p className={panel.note}>
            La recherche s’est arrêtée. Relancez-la avec « Proposer ».
          </p>
        )}
        {layouts ? (
          <Results layouts={layouts} />
        ) : (
          <p className={panel.note}>
            Des milliers de dispositions sont essayées, les trois mieux notées
            sont gardées. Les meubles fixes ne bougent pas.
          </p>
        )}
      </div>
    </section>
  );
};

/* ---- advice ---- */

const Advice = ({
  issue,
  room,
}: {
  readonly issue: Issue;
  readonly room: Room;
}) => (
  <li>
    <button
      type="button"
      className={styles.issue}
      onClick={() => {
        const { doc } = useEditor.getState();
        const [id] = issue.itemIds;
        select(
          itemById(doc, id)
            ? { kind: 'item', id: id! }
            : { kind: 'room', id: room.id },
          true,
        );
      }}
    >
      <span
        className={styles.dot}
        data-severity={issue.severity}
        title={SEVERITIES[issue.severity]}
      />
      <span>
        {issue.message}
        <small>
          {SEVERITIES[issue.severity]},{' '}
          {CATEGORIES[issue.category].toLowerCase()}
        </small>
      </span>
    </button>
  </li>
);

const RoomAdvice = ({
  room,
  report,
  open,
}: {
  readonly room: Room;
  readonly report: RoomReport;
  readonly open: boolean;
}) => {
  const [toggled, setToggled] = useState<boolean | null>(null);
  // Two windows on the same side get the same advice: once is enough.
  const issues = report.issues
    .filter(
      ({ message }, i, all) =>
        all.findIndex((other) => other.message === message) === i,
    )
    .toSorted((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  if (issues.length === 0) return null;
  return (
    <details
      className={styles.room}
      open={toggled ?? open}
      onToggle={(event) => {
        const { open: now } = event.currentTarget;
        if (now !== (toggled ?? open)) setToggled(now);
      }}
    >
      <summary>
        <ChevronIcon />
        <span>{room.name}</span>
        {report.score !== null && (
          <span className={styles.score} data-level={levelOf(report.score)}>
            {report.score}
          </span>
        )}
      </summary>
      <ul>
        {issues.map((issue) => (
          <Advice key={issue.message} issue={issue} room={room} />
        ))}
      </ul>
    </details>
  );
};

export const AnalysisPanel = () => {
  const doc = useDeferredValue(useEditor(shownDoc));
  const current = useEditor((state) => currentRoom(state)?.id);
  const report = analyzePlan(doc);
  const counts = { error: 0, warning: 0, tip: 0, good: 0, info: 0 };
  for (const room of report.rooms.values()) {
    for (const { severity } of room.issues) counts[severity]++;
  }
  const { score, scores } = report;

  return (
    <>
      <section className={panel.section}>
        {score === null || !scores ? (
          <p className={panel.note}>
            Ajoutez des meubles pour obtenir une note et des conseils.
          </p>
        ) : (
          <>
            <h2 className={styles.total}>
              Aménagement : <b>{score}</b> sur 100
            </h2>
            <p className={panel.note}>
              {counts.error} à corriger, {counts.warning} à améliorer,{' '}
              {counts.tip} conseils
            </p>
            <ul className={styles.bars}>
              {(Object.keys(CATEGORIES) as Array<Category>).map((category) => (
                <Bar
                  key={category}
                  label={CATEGORIES[category]}
                  score={scores[category]}
                />
              ))}
            </ul>
          </>
        )}
      </section>
      {doc.rooms.length > 0 && <Layouts />}
      <section className={panel.section}>
        {doc.rooms.length > 0 && <h3>Par pièce</h3>}
        {doc.rooms
          .toSorted(
            (a, b) =>
              (report.rooms.get(a.id)!.score ?? 101) -
              (report.rooms.get(b.id)!.score ?? 101),
          )
          .map((room) => (
            <RoomAdvice
              key={room.id}
              room={room}
              report={report.rooms.get(room.id)!}
              open={room.id === current}
            />
          ))}
      </section>
      <section className={panel.section}>
        <p className={panel.note}>
          Repères : passages de 80 cm (60 au minimum), 60 cm de chaque côté d’un
          lit, 75 cm derrière une table, 80 à 90 cm devant une armoire ou une
          cuisine. Le feng shui est une tradition, pas une règle technique :
          prenez ce qui vous parle.
        </p>
      </section>
    </>
  );
};
