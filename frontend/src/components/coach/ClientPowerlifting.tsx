import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Settings } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSessionDraft } from '../../hooks/useSessionDraft';
import { DecimalInput } from '../ui/decimal-input';
import { apiErrorMessage, daysAgo, useClientData, YEAR_DAYS } from '../../lib/coach/api';
import { bestLifts, type Lift } from '../../lib/powerlifting';
import type { RecentWorkout } from '../../lib/workout/types';
import {
  isSavedPowerProfile,
  MAX_KEYS,
  POWER_LABELS,
  POWER_LIFTS,
  sameProfile,
  usePowerProfile,
  useSavePowerProfile,
  type PowerProfile,
  type SavedPowerProfile,
} from '../../lib/coach/powerlifting';
import { meetTotals, usePowerMeets } from '../../lib/coach/powerMeets';
import { useRecalculate } from './OutdatedLoads';
import { confirmAction } from '../../lib/confirmation';
import { QueryErrorNotice } from '../QueryErrorNotice';
import {
  bestMark,
  isMarkDraft,
  markErrors,
  markTouched,
  PowerMarksEditor,
  withMark,
  type MarkDraft,
} from './PowerMarksEditor';
import { PowerMeets } from './PowerMeets';
import { PowerProgress } from './PowerProgress';
import { PowerExerciseMappings } from './PowerExerciseMappings';
import { Select } from '@/components/ui/select';
import { formatShortDate, todayIso } from '@/components/ui/date-picker';
import '../../styles/coach-powerlifting.css';
import { daysUntilText } from '@/lib/coach/home';
import { formatAmount, formatNumber } from '../../utils/formatNumber';
import { who } from '@/lib/coach/who';
import { EdgeTabs } from './EdgeTabs';
import { PowerRecent } from './PowerRecent';
import { isUnavailable } from '@/lib/workout/api';

// Cada apartado en su pestaña; Ajustes va aparte, como botón, porque se toca poco.
const VIEWS = [
  ['resumen', 'Resumen'],
  ['marcas', 'Marcas'],
  ['seguimiento', 'Seguimiento S/B/D'],
  ['competiciones', 'Competiciones'],
  ['ajustes', 'Ajustes'],
] as const;
type View = (typeof VIEWS)[number][0];
type FormView = Extract<View, 'resumen' | 'marcas' | 'ajustes'>;

/** La próxima competición sin archivar, con los días que faltan y el total de los intentos. */
function useNextMeet(linkId: string) {
  const meets = usePowerMeets(linkId);
  const today = todayIso();
  const next = (meets.data ?? [])
    .filter((m) => !m.content.archived && m.content.date >= today)
    .sort((a, b) => a.content.date.localeCompare(b.content.date))[0];
  const days = next
    ? Math.round(
        (new Date(`${next.content.date}T12:00:00`).getTime() -
          new Date(`${today}T12:00:00`).getTime()) /
          86400000,
      )
    : 0;
  const { planned = null, actual = null } = next ? meetTotals(next.content.attempts) : {};
  return { query: meets, next, days, planned, actual };
}

export default function ClientPowerlifting({
  linkId,
  canEdit,
}: {
  linkId: string;
  canEdit: boolean;
}) {
  const query = usePowerProfile(linkId);
  const meet = useNextMeet(linkId);
  const [params] = useSearchParams();
  const view: View = VIEWS.find(([id]) => id === params.get('vista'))?.[0] ?? 'resumen';
  const href = (id: View) => {
    const next = new URLSearchParams(params);
    next.set('vista', id);
    next.delete('competicion');
    return `?${next}`;
  };
  return (
    <section className="pw athlete-manage" aria-labelledby="pw-title">
      <h2 id="pw-title" className="sr-only">
        Powerlifting
      </h2>
      <div className="pw-head">
        <EdgeTabs className="athlete-manage-tabs" label="Apartados de powerlifting">
          {VIEWS.filter(([id]) => id !== 'ajustes').map(([id, label]) => (
            <Link key={id} to={href(id)} replace aria-current={id === view ? 'page' : undefined}>
              {label}
            </Link>
          ))}
        </EdgeTabs>
        <div className="pw-head-side">
          {/* Resumen and Competiciones already have it on the page. */}
          {meet.next && view !== 'resumen' && view !== 'competiciones' && (
            <p className="pw-head-next">
              Próxima: <b>{meet.next.content.name}</b> · {formatShortDate(meet.next.content.date)} ·{' '}
              {daysUntilText(meet.next.content.date).toLocaleLowerCase('es')}
            </p>
          )}
          <Link
            className="pw-settings-link"
            to={href('ajustes')}
            replace
            aria-current={view === 'ajustes' ? 'page' : undefined}
          >
            <Settings size={15} aria-hidden /> Ajustes
          </Link>
        </div>
      </div>
      <div className="athlete-manage-panel pw-panel">
        {query.isError || isUnavailable(query) ? (
          <QueryErrorNotice pending={query.isFetching} retry={() => void query.refetch()} />
        ) : query.isPending ? (
          <p role="status" className="state-loading">
            Cargando perfil de powerlifting…
          </p>
        ) : view === 'competiciones' ? (
          <PowerMeets linkId={linkId} profile={query.data.profile} canEdit={canEdit} />
        ) : view === 'seguimiento' ? (
          <PowerProgress linkId={linkId} profile={query.data.profile} />
        ) : (
          <PowerForm
            key={`${query.data.version}:${canEdit}`}
            view={view}
            saved={query.data}
            canEdit={canEdit}
            reload={() => void query.refetch()}
            marksHref={href('marcas')}
            meetsHref={href('competiciones')}
            progressHref={href('seguimiento')}
          />
        )}
      </div>
    </section>
  );
}

function PowerForm({
  view,
  saved,
  canEdit,
  reload,
  marksHref,
  meetsHref,
  progressHref,
}: {
  view: FormView;
  saved: SavedPowerProfile;
  canEdit: boolean;
  reload: () => void;
  marksHref: string;
  meetsHref: string;
  progressHref: string;
}) {
  // El borrador vive en la sesión, así que cambiar de apartado no pierde lo escrito.
  const draft = useSessionDraft(`powerlifting:${saved.linkId}`, saved, isSavedPowerProfile);
  const save = useSavePowerProfile(saved.linkId);
  const [error, setError] = useState<string | null>(null);
  const value = canEdit ? draft.value : saved;
  const profile = value.profile;
  // A save that reached the server but whose answer was lost is not another version.
  const adopted =
    draft.dirty && value.version !== saved.version && sameProfile(profile, saved.profile);
  const stale = value.version !== saved.version && !adopted;
  const set = (patch: Partial<PowerProfile>) =>
    draft.setValue({ ...value, profile: { ...profile, ...patch } });
  const navigate = useNavigate();
  // The mark being written is kept apart until it is whole; one just opened is no change yet.
  const typed = useSessionDraft<MarkDraft | null>(
    `powerlifting-mark:${saved.linkId}`,
    null,
    isMarkDraft,
  );
  const [opened, setOpened] = useState<MarkDraft | null>(null);
  const [asked, setAsked] = useState(0);
  const mark = canEdit ? (typed.value ?? opened) : null;
  const pending = mark && markTouched(mark, profile.marks) ? mark : null;
  const dirty = draft.dirty || !!pending;
  const setMark = (next: MarkDraft | null) => {
    setOpened(next);
    if (!next) setAsked(0);
    if (next && markTouched(next, profile.marks)) typed.setValue(next);
    else typed.clear();
  };
  const recalculate = useRecalculate(saved.linkId);
  // What is published keeps the kilos worked out at the time: a new maximum asks about them.
  const offerRefresh = async (before: SavedPowerProfile, after: SavedPowerProfile) => {
    // Only the maximum: the kilos the athlete has may come from an even earlier one, not from `before`.
    const changes = POWER_LIFTS.flatMap((lift) => {
      const from = before.profile.trainingMax[MAX_KEYS[lift]];
      const to = after.profile.trainingMax[MAX_KEYS[lift]];
      if (from === to || from == null || to == null) return [];
      const step = to - from;
      return [
        `${POWER_LABELS[lift]}: TM ${formatAmount(from)} → ${formatAmount(to)} kg (${step > 0 ? '+' : '−'}${formatAmount(Math.abs(step))} kg)`,
      ];
    });
    await recalculate(changes);
  };
  useEffect(() => {
    if (!adopted) return;
    draft.clear();
    void recalculate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it is found to be saved
  }, [adopted]);
  return (
    <form
      className="pw-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canEdit || stale || save.isPending) return;
        setError(null);
        let value = draft.value;
        if (pending) {
          const { kg, date } = markErrors(pending);
          if (kg || date) {
            setAsked(asked + 1);
            if (view !== 'marcas') void navigate(marksHref, { replace: true });
            return;
          }
          value = {
            ...value,
            profile: { ...value.profile, marks: withMark(value.profile.marks, pending) },
          };
          draft.setValue(value);
        }
        setMark(null);
        const cleared = POWER_LIFTS.filter(
          (lift) =>
            saved.profile.trainingMax[MAX_KEYS[lift]] != null &&
            value.profile.trainingMax[MAX_KEYS[lift]] == null,
        );
        if (
          cleared.length > 0 &&
          !(await confirmAction({
            title: 'Quitar el training max',
            description: `Sin TM de ${cleared.map((lift) => POWER_LABELS[lift].toLocaleLowerCase('es')).join(' ni de ')}, no podrás publicar semanas con sus porcentajes.`,
            confirmLabel: 'Quitar',
            destructive: true,
          }))
        )
          return;
        const maxChanged = POWER_LIFTS.some(
          (lift) =>
            value.profile.trainingMax[MAX_KEYS[lift]] != null &&
            value.profile.trainingMax[MAX_KEYS[lift]] !== saved.profile.trainingMax[MAX_KEYS[lift]],
        );
        save.mutate(value, {
          onSuccess: () => {
            draft.clear();
            toast.success('Perfil de powerlifting guardado');
            if (maxChanged) void offerRefresh(saved, value);
          },
          onError: (cause) => {
            setError(apiErrorMessage(cause, 'No se pudo guardar. Conservamos tu borrador.'));
            if ((cause as { response?: { status?: number } }).response?.status === 409) reload();
          },
        });
      }}
    >
      {!canEdit && (
        <p role="status" className="pw-hint">
          Solo lectura. El {who.one} debe permitirte editar su entrenamiento para guardar cambios.
        </p>
      )}
      <fieldset disabled={!canEdit || save.isPending} className="pw-body">
        {view === 'resumen' && (
          <PowerSummary
            linkId={saved.linkId}
            profile={profile}
            set={set}
            marksHref={marksHref}
            meetsHref={meetsHref}
            progressHref={progressHref}
          />
        )}
        {view === 'marcas' && (
          <section className="pw-marks-view" aria-label="Marcas">
            <MarksStrip linkId={saved.linkId} profile={profile} />
            <PowerMarksEditor
              marks={profile.marks}
              trainingMax={profile.trainingMax}
              readOnly={!canEdit}
              onChange={(marks) => set({ marks })}
              draft={mark}
              setDraft={setMark}
              asked={asked}
              onAsk={() => setAsked(asked + 1)}
            />
          </section>
        )}
        {view === 'ajustes' && <PowerSettings linkId={saved.linkId} profile={profile} set={set} />}
      </fieldset>
      {(canEdit || stale || error) && (
        <div className="pw-save">
          {canEdit && dirty && (
            <p role="status" className="pw-hint">
              {draft.notice ?? typed.notice}
            </p>
          )}
          {stale && (
            <p role="alert">
              Existe una versión más reciente. Tu borrador sigue disponible; revisa tus cambios
              antes de descartarlo y cargar la versión guardada.
            </p>
          )}
          {error && (
            <div role="alert">
              <p>{error}</p>
              <button type="button" className="btn btn-secondary mt-2" onClick={reload}>
                Consultar versión guardada
              </button>
            </div>
          )}
          {canEdit && (
            <div className="pw-save-actions">
              <span className="pw-hint">
                {dirty ? 'Tienes cambios sin guardar.' : 'Sin cambios pendientes.'}
              </span>
              {dirty && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={save.isPending}
                  onClick={() => {
                    draft.clear();
                    setMark(null);
                    setError(null);
                  }}
                >
                  Descartar cambios
                </button>
              )}
              <button className="btn btn-primary" disabled={save.isPending || stale || !dirty}>
                {save.isPending ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
          )}
        </div>
      )}
    </form>
  );
}

/** «2 dic», with the year only when it is not this one: a mark's date stays on one line. */
const shortDate = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    ...(iso.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }),
  });

/** La suma de los récords frente al objetivo de la próxima competición. */
function MarksStrip({ linkId, profile }: { linkId: string; profile: PowerProfile }) {
  const { next, planned } = useNextMeet(linkId);
  const bests = POWER_LIFTS.map((lift) => bestMark(profile.marks, lift));
  if (bests.every((b) => !b)) return null;
  const sum = bests.reduce((acc, b) => acc + (b?.kg ?? 0), 0);
  const target = next?.content.targetTotal ?? planned;
  const kg = (n: number) => formatNumber(n, 2);
  return (
    <div className="pw-strip">
      <p className="pw-strip-total">
        <span>Suma de récords</span>
        <strong>
          {kg(sum)}
          <small>kg</small>
        </strong>
      </p>
      {bests.some((b) => !b) && <p>Falta algún levantamiento; la suma está incompleta.</p>}
      {next && target ? (
        <p>
          {next.content.targetTotal ? 'Objetivo' : 'Intentos previstos'} en {next.content.name}:{' '}
          <b>{kg(target)} kg</b> ·{' '}
          {sum >= target ? (
            <b>lo supera en {kg(sum - target)} kg</b>
          ) : (
            <>
              faltan <b>{kg(target - sum)} kg</b>
            </>
          )}
        </p>
      ) : (
        <p>Sin objetivo de total en una competición próxima.</p>
      )}
    </div>
  );
}

/** 90 % of a single, rounded to the 2,5 kg the plates allow: a usual training max. */
const suggestedTm = (kg: number) => Math.round((kg * 0.9) / 2.5) * 2.5;

/**
 * A record well past the training max means the reference fell behind. One line for every lift,
 * proposing 90 % of the record, and «No ahora» silences it until a new record comes in.
 */
function TmBehind({
  linkId,
  profile,
  set,
}: {
  linkId: string;
  profile: PowerProfile;
  set: (patch: Partial<PowerProfile>) => void;
}) {
  const storeKey = `pw-tm-dismissed:${linkId}`;
  const [dismissed, setDismissed] = useState(
    () => new Set((localStorage.getItem(storeKey) ?? '').split(',').filter(Boolean)),
  );
  const behind = POWER_LIFTS.flatMap((lift) => {
    const tm = profile.trainingMax[MAX_KEYS[lift]];
    const best = bestMark(profile.marks, lift);
    if (!tm || !best) return [];
    const to = suggestedTm(best.kg);
    return to > tm && !dismissed.has(best.id) ? [{ lift, tm, best, to }] : [];
  });
  if (behind.length === 0) return null;
  return (
    <div className="pw-hint pw-tm-behind" role="status" data-warn>
      <span>
        TM por detrás de sus récords:{' '}
        {behind
          .map(
            ({ lift, tm, best, to }) =>
              `${POWER_LABELS[lift]} ${formatAmount(tm)} → ${formatAmount(to)} kg (90 % de ${formatAmount(best.kg)})`,
          )
          .join(' · ')}
      </span>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          const trainingMax = { ...profile.trainingMax };
          behind.forEach(({ lift, to }) => (trainingMax[MAX_KEYS[lift]] = to));
          set({ trainingMax });
        }}
      >
        {behind.length === 1 ? 'Subirlo' : 'Subirlos'}
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          // The records it was about: a new record of the lift brings the notice back.
          const next = new Set([...dismissed, ...behind.map(({ best }) => best.id)]);
          localStorage.setItem(storeKey, [...next].join(','));
          setDismissed(next);
        }}
      >
        No ahora
      </button>
    </div>
  );
}

function PowerSummary({
  linkId,
  profile,
  set,
  marksHref,
  meetsHref,
  progressHref,
}: {
  linkId: string;
  profile: PowerProfile;
  set: (patch: Partial<PowerProfile>) => void;
  marksHref: string;
  meetsHref: string;
  progressHref: string;
}) {
  const meets = useNextMeet(linkId);
  const { next, planned, actual } = meets;
  const [since] = useState(() => daysAgo(YEAR_DAYS));
  const recent = useClientData<RecentWorkout[]>(linkId, `workouts/recent?since=${since}`, true);
  const estimated = useMemo(() => bestLifts(recent.data ?? []), [recent.data]);
  return (
    <div className="pw-summary">
      <section className="card pw-card pw-summary-tm" aria-labelledby="pw-tm-title">
        <h3 id="pw-tm-title">Máximos de entrenamiento (TM)</h3>
        <div className="pw-tm">
          {POWER_LIFTS.map((lift) => (
            <label key={lift} className="pw-tm-field">
              <span>{POWER_LABELS[lift]}</span>
              <span className="pw-tm-input">
                <DecimalInput
                  placeholder="—"
                  value={profile.trainingMax[MAX_KEYS[lift]]}
                  onChange={(value) =>
                    set({
                      trainingMax: {
                        ...profile.trainingMax,
                        [MAX_KEYS[lift]]: value,
                      },
                    })
                  }
                />
                <span aria-hidden="true">kg</span>
              </span>
            </label>
          ))}
        </div>
        {POWER_LIFTS.some((lift) => (profile.trainingMax[MAX_KEYS[lift]] ?? 0) > 450) && (
          <p className="pw-hint" role="status" data-warn>
            Hay un TM por encima de 450 kg: revisa que no sobre una cifra antes de guardar.
          </p>
        )}
        <TmBehind linkId={linkId} profile={profile} set={set} />
      </section>
      <section className="card pw-card" aria-labelledby="pw-best-title">
        <div className="pw-card-head">
          <h3 id="pw-best-title">Mejores marcas</h3>
          <Link className="pw-link" to={marksHref} replace>
            {profile.marks.length
              ? `Ver las ${profile.marks.length} marcas`
              : 'Anotar la primera marca'}
          </Link>
        </div>
        <dl className="pw-best">
          {POWER_LIFTS.map((lift) => {
            const best = profile.marks
              .filter((m) => m.lift === lift && m.kg > 0)
              .sort((a, b) => b.kg - a.kg || b.date.localeCompare(a.date))[0];
            // Without a mark, the estimate the athlete already sees on their own screen.
            const guess = estimated[lift.toLowerCase() as Lift];
            return (
              <div key={lift}>
                <dt>{POWER_LABELS[lift]}</dt>
                <dd>
                  {best
                    ? `${formatNumber(best.kg, 2)} kg`
                    : guess
                      ? `${formatNumber(guess.e1rm, 1)} kg`
                      : '—'}
                </dd>
                <dd className="pw-best-meta">
                  {best
                    ? `${shortDate(best.date)} · ${best.context === 'COMPETITION' ? 'competición' : 'entreno'}`
                    : guess
                      ? `${shortDate(format(guess.date, 'yyyy-MM-dd'))} · estimado`
                      : 'Sin marcas'}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
      <section className="card pw-card" aria-labelledby="pw-next-title">
        <div className="pw-card-head">
          <h3 id="pw-next-title">Próxima competición</h3>
          <Link className="pw-link" to={meetsHref} replace>
            Ver competiciones
          </Link>
        </div>
        {isUnavailable(meets.query) ? (
          <QueryErrorNotice
            retry={() => void meets.query.refetch()}
            pending={meets.query.isFetching}
          />
        ) : meets.query.isPending ? (
          <p className="pw-hint state-loading">Cargando…</p>
        ) : next ? (
          <div className="pw-next">
            <strong>{next.content.name}</strong>
            <span>
              {shortDate(next.content.date)} ·{' '}
              {daysUntilText(next.content.date).toLocaleLowerCase('es')}
            </span>
            <span className="pw-hint">
              {next.content.targetTotal
                ? `Objetivo de total: ${formatAmount(next.content.targetTotal)} kg`
                : 'Sin total objetivo'}
              {actual
                ? ` · Total: ${formatAmount(actual)} kg`
                : planned
                  ? ` · Intentos previstos: ${formatAmount(planned)} kg`
                  : ''}
            </span>
          </div>
        ) : (
          <p className="pw-empty">No hay ninguna competición próxima.</p>
        )}
      </section>
      <PowerRecent linkId={linkId} profile={profile} progressHref={progressHref} />
    </div>
  );
}

function PowerSettings({
  linkId,
  profile,
  set,
}: {
  linkId: string;
  profile: PowerProfile;
  set: (patch: Partial<PowerProfile>) => void;
}) {
  return (
    <div className="pw-settings">
      <section className="card pw-card" aria-labelledby="pw-spec-title">
        <h3 id="pw-spec-title">Especialización</h3>
        <label className="switch-row">
          <input
            type="checkbox"
            className="switch"
            checked={profile.enabled}
            onChange={(e) => set({ enabled: e.target.checked })}
          />
          Especialización en powerlifting activa
        </label>
        <div className="pw-settings-fields">
          <label className="pw-field">
            Equipamiento
            <Select
              className="form-input min-h-11"
              value={profile.equipment}
              onChange={(e) => set({ equipment: e.target.value as PowerProfile['equipment'] })}
            >
              <option value="CLASSIC">Clásico / raw</option>
              <option value="EQUIPPED">Equipado</option>
              <option value="OTHER">Otro</option>
            </Select>
          </label>
          <label className="pw-field">
            Federación de referencia (opcional)
            <input
              className="form-input min-h-11"
              maxLength={100}
              value={profile.federation}
              onChange={(e) => set({ federation: e.target.value })}
            />
          </label>
        </div>
      </section>
      <section className="card pw-card">
        <label className="pw-field">
          Notas de entrenamiento
          <textarea
            className="form-input"
            rows={4}
            maxLength={2000}
            value={profile.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </label>
      </section>
      <section className="card pw-card pw-mappings">
        <PowerExerciseMappings
          linkId={linkId}
          value={profile.exerciseMappings ?? []}
          onChange={(exerciseMappings) => set({ exerciseMappings })}
        />
      </section>
    </div>
  );
}
