import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { useSessionDraft } from '../../hooks/useSessionDraft';
import { apiErrorMessage, formatCoachDate } from '../../lib/coach/api';
import { confirmAction } from '../../lib/confirmation';
import {
  isPowerMeet,
  marksToAdd,
  useDeletePowerMeet,
  useSavePowerMeet,
  type MeetContent,
  type PowerMeet,
} from '../../lib/coach/powerMeets';
import {
  isSavedPowerProfile,
  usePowerProfile,
  useSavePowerProfile,
} from '../../lib/coach/powerlifting';
import { readDraft } from '../../lib/sessionDrafts';
import { useAuth } from '../../context/AuthContext';
import { PowerAttemptsEditor } from './PowerAttemptsEditor';
import { PowerBlocksEditor } from './PowerBlocksEditor';
import { askField } from '@/utils/askField';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Select } from '@/components/ui/select';
import { DecimalInput } from '@/components/ui/decimal-input';
import { DatePicker } from '@/components/ui/date-picker';
import { categoryLabel } from '@/lib/coach/powerMeets';

export function PowerMeetForm({
  saved,
  canEdit,
  reload,
  onSaved,
  onBack,
  others = [],
}: {
  saved: PowerMeet;
  canEdit: boolean;
  reload: () => void;
  onSaved: (id: string | null) => void;
  /** Back to the list of meets. */
  onBack: () => void;
  /** The athlete's other meets, to catch a second one on the same day before saving. */
  others?: PowerMeet[];
}) {
  const draft = useSessionDraft(
    `power-meet:${saved.linkId}:${saved.id || 'new'}`,
    saved,
    isPowerMeet,
  );
  const save = useSavePowerMeet(saved.linkId);
  const remove = useDeletePowerMeet(saved.linkId);
  const { user } = useAuth();
  const profile = usePowerProfile(saved.linkId).data;
  const saveProfile = useSavePowerProfile(saved.linkId);
  const [error, setError] = useState<string | null>(null);
  const [noDate, setNoDate] = useState(false);
  const [view, setView] = useState<'PREP' | 'DAY'>('PREP');
  const value = canEdit ? draft.value : saved;
  const content = value.content;
  const stale = value.version !== saved.version;
  const set = (patch: Partial<MeetContent>) =>
    draft.setValue({ ...value, content: { ...content, ...patch } });
  const today = new Date().toLocaleDateString('sv-SE');
  const clash = content.archived
    ? undefined
    : others.find(
        (m) => m.id !== saved.id && !m.content.archived && m.content.date === content.date,
      );
  const recorded = content.attempts.some((a) => a.result !== 'PENDING');
  // Of what is saved, not of what is being written.
  const newMarks =
    saved.id && profile && !draft.dirty ? marksToAdd(saved, profile.profile.marks, today) : [];
  const addMarks = () => {
    if (!profile || saveProfile.isPending) return;
    // Saving under it would leave that draft out of date.
    if (
      readDraft(`${user?.email ?? 'anonymous'}:powerlifting:${saved.linkId}`, isSavedPowerProfile)
    )
      return void toast.error('Guarda o descarta antes los cambios de Powerlifting');
    const marks = [...profile.profile.marks, ...newMarks];
    if (marks.length > 200) return void toast.error('Ya hay 200 marcas: borra alguna antes');
    saveProfile.mutate(
      { ...profile, profile: { ...profile.profile, marks } },
      {
        onSuccess: () =>
          toast.success(
            newMarks.length === 1 ? '1 marca añadida' : `${newMarks.length} marcas añadidas`,
          ),
        onError: (cause) => toast.error(apiErrorMessage(cause, 'No se pudieron añadir las marcas')),
      },
    );
  };
  return (
    <form
      className="pw-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!canEdit || stale || save.isPending) return;
        const missing = e.currentTarget.querySelector<HTMLElement>(':is(input, textarea):invalid');
        if (missing) {
          const isDate = missing.classList.contains('ui-date-proxy');
          setNoDate(isDate);
          if (isDate) missing.focus();
          else askField(missing);
          toast.error(isDate ? 'Elige la fecha que falta' : 'Completa el campo marcado');
          return;
        }
        setError(null);
        save.mutate(value, {
          onSuccess: (result) => {
            draft.clear();
            onSaved(result.id);
            toast.success('Competición guardada');
          },
          onError: (cause) =>
            setError(
              apiErrorMessage(cause, 'No se pudo guardar la competición. Conservamos tu borrador.'),
            ),
        });
      }}
    >
      <div className="pw-meet-top">
        <button
          type="button"
          className="btn btn-secondary"
          aria-label="Volver a competiciones"
          title="Volver a competiciones"
          onClick={onBack}
        >
          <ArrowLeft size={16} aria-hidden />
        </button>
        <h3 className="pw-meet-title">{saved.id ? saved.content.name : 'Nueva competición'}</h3>
        <nav aria-label="Vista de la competición">
          <SegmentedControl
            value={view}
            onChange={(next) => setView(next as typeof view)}
            options={[
              { value: 'PREP', label: 'Preparación' },
              {
                value: 'DAY',
                label: 'Día de competición',
                blocked:
                  !content.name.trim() || !content.date
                    ? 'Pon antes el nombre y la fecha'
                    : undefined,
              },
            ]}
          />
        </nav>
      </div>
      {!canEdit && <p>Solo lectura con los permisos actuales de entrenamiento.</p>}
      <fieldset disabled={!canEdit || save.isPending} className="pw-meet-body">
        {view === 'PREP' && (
          <>
            <section className="card pw-card pw-meet-data">
              <h4>Datos de la competición</h4>
              <div className="pw-meet-fields">
                <label className="pw-field">
                  Nombre de la competición
                  <input
                    className="form-input min-h-11"
                    required
                    maxLength={120}
                    value={content.name}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                </label>
                <label className="pw-field">
                  Fecha de competición
                  <DatePicker
                    className="form-input min-h-11"
                    required
                    aria-invalid={noDate && !content.date}
                    value={content.date}
                    ahead
                    onChange={(date) => set({ date })}
                  />
                </label>
                <label className="pw-field">
                  Equipamiento
                  <Select
                    className="form-input min-h-11"
                    value={content.equipment}
                    onChange={(e) => set({ equipment: e.target.value as MeetContent['equipment'] })}
                  >
                    <option value="CLASSIC">Clásico / raw</option>
                    <option value="EQUIPPED">Equipado</option>
                    <option value="OTHER">Otro</option>
                  </Select>
                </label>
                <label className="pw-field">
                  Federación
                  <input
                    className="form-input min-h-11"
                    maxLength={100}
                    value={content.federation}
                    onChange={(e) => set({ federation: e.target.value })}
                  />
                </label>
                <label className="pw-field">
                  Categoría (opcional)
                  <input
                    className="form-input min-h-11"
                    maxLength={80}
                    value={content.category}
                    onChange={(e) => set({ category: e.target.value })}
                  />
                </label>
                <label className="pw-field">
                  Objetivo de total (kg)
                  <DecimalInput
                    className="form-input min-h-11"
                    value={content.targetTotal}
                    onChange={(targetTotal) => set({ targetTotal })}
                  />
                </label>
                <label className="pw-field">
                  Referencia de reglas
                  <Select
                    className="form-input min-h-11"
                    value={content.rules}
                    onChange={(e) => set({ rules: e.target.value as MeetContent['rules'] })}
                  >
                    <option value="CUSTOM">Reglas de la organización</option>
                    <option value="IPF_2026">IPF · marzo de 2026</option>
                  </Select>
                </label>
              </div>
              {clash ? (
                <p className="pw-hint" data-warn role="status">
                  Ese día ya está «{clash.content.name}». Cambia la fecha o archiva la otra.
                </p>
              ) : (
                !saved.id &&
                content.date &&
                content.date < today && (
                  <p className="pw-hint" data-warn role="status">
                    Fecha pasada: se guardará como una competición ya celebrada.
                  </p>
                )
              )}
              {content.rules === 'IPF_2026' && (
                <p className="pw-hint">
                  Avisos orientativos sobre incrementos; no validan inscripción, récords ni
                  decisiones arbitrales.{' '}
                  <a
                    className="underline"
                    href="https://www.powerlifting.sport/fileadmin/ipf/data/rules/technical-rules/english/2026_IPF_Technical_Rulebook__effective_01_March_2026__v3.pdf"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Consultar reglamento IPF 2026 (PDF)
                  </a>
                  .
                </p>
              )}
            </section>
            <PowerBlocksEditor
              linkId={saved.linkId}
              blocks={content.blocks}
              date={content.date}
              canEdit={canEdit}
              onChange={(blocks) => set({ blocks })}
            />
            <section className="card pw-card">
              <label className="pw-field">
                Notas de competición
                <textarea
                  className="form-input"
                  rows={3}
                  maxLength={2000}
                  value={content.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                />
              </label>
              <label className="pw-check" hidden={!saved.id}>
                <input
                  type="checkbox"
                  checked={content.archived}
                  onChange={(e) => set({ archived: e.target.checked })}
                />
                Archivar competición conservando los resultados
              </label>
            </section>
          </>
        )}
        {view === 'DAY' && (
          <>
            <p className="pw-hint">
              {formatCoachDate(content.date)} ·{' '}
              {content.category ? categoryLabel(content.category) : 'Sin categoría'} ·{' '}
              {{ CLASSIC: 'Clásico / raw', EQUIPPED: 'Equipado', OTHER: 'Otro' }[content.equipment]}
            </p>
            <PowerAttemptsEditor
              attempts={content.attempts}
              rules={content.rules}
              onChange={(attempts) => set({ attempts })}
            />
          </>
        )}
      </fieldset>
      {canEdit && draft.notice && (
        <p role="status" className="coach-description">
          {draft.notice}
        </p>
      )}
      {stale && (
        <p role="alert">
          La competición tiene una versión más reciente. Conservamos tu borrador para que puedas
          revisarlo antes de descartarlo.
        </p>
      )}
      {error && (
        <div role="alert">
          <p>{error}</p>
          {saved.id && (
            <button type="button" className="btn btn-secondary mt-2" onClick={reload}>
              Consultar competición guardada
            </button>
          )}
        </div>
      )}
      {canEdit && (
        <div className="pw-save pw-save-actions">
          <button
            className="btn btn-primary"
            disabled={save.isPending || stale || !draft.dirty || !!clash}
            title={clash ? 'Ese día ya tiene otra competición' : undefined}
          >
            {save.isPending ? 'Guardando…' : 'Guardar competición'}
          </button>
          {newMarks.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={saveProfile.isPending}
              onClick={addMarks}
            >
              Pasar a Marcas
            </button>
          )}
          {draft.dirty && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={save.isPending}
              onClick={() => {
                draft.clear();
                setError(null);
              }}
            >
              Descartar borrador de competición
            </button>
          )}
          {saved.id && (
            <button
              type="button"
              className="btn btn-secondary pw-delete"
              disabled={remove.isPending || save.isPending}
              onClick={async () => {
                const ok = await confirmAction({
                  title: `¿Borrar «${saved.content.name}»?`,
                  description: recorded
                    ? 'Tiene intentos registrados y se perderán. Si solo quieres quitarla de la lista, archívala.'
                    : 'Se borra con sus bloques e intentos. No se puede deshacer.',
                  confirmLabel: 'Borrar competición',
                  destructive: true,
                });
                if (!ok) return;
                remove.mutate(saved.id, {
                  onSuccess: () => {
                    draft.clear();
                    onSaved(null);
                    toast.success('Competición borrada');
                  },
                  onError: (cause) =>
                    setError(apiErrorMessage(cause, 'No se pudo borrar la competición.')),
                });
              }}
            >
              Borrar competición
            </button>
          )}
        </div>
      )}
    </form>
  );
}
