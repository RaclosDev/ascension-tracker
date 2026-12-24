import { confirmAction } from '../../lib/confirmation';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { useNutritionTemplate, useNutritionTemplates } from '@/lib/coach/nutritionTemplates';
import { nutritionDraft, type NutritionDraft } from '@/lib/coach/nutritionDraft';
import { NutritionPlanSummary } from './NutritionPlanSummary';
import { Select } from '@/components/ui/select';
import { isUnavailable } from '@/lib/workout/api';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';

export function NutritionTemplatePicker({
  onCopy,
  dirty,
  disabled,
  children,
}: {
  onCopy: (fields: NutritionDraft) => void;
  dirty: boolean;
  disabled: boolean;
  /** Other actions on the draft, shown on the same row as the library button. */
  children?: ReactNode;
}) {
  // Biblioteca › «Aplicar a…» llega con ?pauta=<id>; se lee de la URL porque esta sección
  // también se monta fuera de un Router en las pruebas.
  const [params] = useState(() => new URLSearchParams(window.location.search));
  // Sent from the library to this athlete: the plan loads by itself, unless a draft would be lost.
  const [arriving, setArriving] = useState(() => !disabled && !dirty && params.has('pauta'));
  const [open, setOpen] = useState(() => !disabled && dirty && params.has('pauta'));
  const [id, setId] = useState(() => params.get('pauta') ?? '');
  const selectId = useId();
  const list = useNutritionTemplates(open);
  const selected = useNutritionTemplate((open || arriving) && id ? id : null);
  const copy = useRef(onCopy);
  useEffect(() => {
    copy.current = onCopy;
  });
  const sent = arriving ? selected.data : undefined;
  const failed = arriving && selected.isError;
  useEffect(() => {
    if (failed) {
      setArriving(false);
      setOpen(true);
    }
    if (!sent) return;
    setArriving(false);
    copy.current(nutritionDraft(sent.content));
    toast.success(`«${sent.name}» cargada: ajústala y publícala`);
  }, [sent, failed]);
  return (
    // No box of its own: the bar stays in sight down the whole plan, not just this piece.
    <section className="contents">
      <div className="plan-publish-bar">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={disabled}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Usar pauta de biblioteca
        </button>
        {children}
      </div>
      {open && (
        <div className="card flex flex-col gap-3">
          {!list.isError && isUnavailable(list) ? (
            <QueryErrorNotice retry={() => void list.refetch()} pending />
          ) : list.isPending ? (
            <p role="status" className="state-loading">
              Cargando biblioteca…
            </p>
          ) : list.isError ? (
            <div role="alert" className="query-error">
              No se pudo cargar la biblioteca.{' '}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void list.refetch()}
              >
                Reintentar biblioteca
              </button>
            </div>
          ) : list.data.length === 0 ? (
            <p>Aún no hay pautas en tu biblioteca.</p>
          ) : (
            <div className="flex flex-col gap-1">
              <label htmlFor={selectId}>Pauta de biblioteca</label>
              <Select
                id={selectId}
                className="form-input min-h-11"
                value={id}
                disabled={disabled}
                onChange={(event) => setId(event.target.value)}
              >
                <option value="">Elige una pauta</option>
                {list.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          {id &&
            (!selected.isError && isUnavailable(selected) ? (
              <QueryErrorNotice retry={() => void selected.refetch()} pending />
            ) : selected.isPending ? (
              <p role="status" className="state-loading">
                Cargando pauta…
              </p>
            ) : selected.isError ? (
              <div role="alert" className="query-error">
                No se pudo cargar esta pauta.{' '}
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void selected.refetch()}
                >
                  Reintentar pauta de biblioteca
                </button>
              </div>
            ) : (
              <>
                <NutritionPlanSummary plan={selected.data.content} />
                <button
                  type="button"
                  className="btn btn-primary self-start"
                  disabled={disabled}
                  onClick={async () => {
                    if (
                      dirty &&
                      !(await confirmAction({
                        title: 'Sustituir borrador',
                        description: '¿Sustituir tu borrador por esta pauta de biblioteca?',
                        confirmLabel: 'Sustituir borrador',
                        destructive: true,
                      }))
                    )
                      return;
                    onCopy(nutritionDraft(selected.data.content));
                    setOpen(false);
                  }}
                >
                  Usar esta pauta
                </button>
              </>
            ))}
          <Link to="/entrenador/planificacion?pestana=nutricion">Abrir biblioteca de pautas</Link>
        </div>
      )}
    </section>
  );
}
