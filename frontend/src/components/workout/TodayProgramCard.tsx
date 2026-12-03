import { programTitle } from '../../lib/coach/programTitle';
import { confirmAction } from '../../lib/confirmation';
import toast from 'react-hot-toast';
import { CalendarCheck, Check, Play } from 'lucide-react';
import { apiErrorMessage, formatCoachDate } from '@/lib/coach/api';
import { WEEKDAY_LABELS } from '@/lib/coach/weekdays';
import { toPrescribedDay, useLeaveProgram, useTodayPlans, type TodayPlan } from '@/lib/coach/today';
import { useWorkoutStore } from '@/lib/workout/store';
import { PrescriptionSummary } from '../coach/PrescriptionSummary';

const PHASE_ORDER = { ACTIVE: 0, UPCOMING: 1, FINISHED: 2 };
const PHASE_LABEL = { ACTIVE: 'Hoy', UPCOMING: 'Próximamente', FINISHED: 'Completado' };

export function TodayProgramCard({ exerciseName }: { exerciseName: (id: string) => string }) {
  const plans = useTodayPlans();
  if (!plans.data?.length) return null;
  // Nearest first; of the weeks still to come only the next one gets a card, the rest a count.
  const sorted = [...plans.data].sort(
    (a, b) => PHASE_ORDER[a.phase] - PHASE_ORDER[b.phase] || a.startDate.localeCompare(b.startDate),
  );
  const upcoming = sorted.filter((plan) => plan.phase === 'UPCOMING');
  const later = upcoming.length - 1;
  return (
    <section aria-label="Hoy" className="flex flex-col gap-3" style={{ marginBottom: '1.5rem' }}>
      {sorted
        .filter((plan) => plan.phase !== 'UPCOMING' || plan === upcoming[0])
        .map((plan) => (
          <PlanCard
            key={plan.assignmentId}
            plan={plan}
            running={sorted.some((other) => other.phase === 'ACTIVE')}
            more={plan === upcoming[0] ? later : 0}
            exerciseName={exerciseName}
          />
        ))}
    </section>
  );
}

function PlanCard({
  plan,
  running,
  more,
  exerciseName,
}: {
  plan: TodayPlan;
  /** Another week is in progress, so an upcoming one follows it. */
  running: boolean;
  /** Weeks prepared after this one: said at the foot of the card, not loose under it. */
  more: number;
  exerciseName: (id: string) => string;
}) {
  const startFromProgramDay = useWorkoutStore((s) => s.startFromProgramDay);
  const leave = useLeaveProgram();
  const byCoach = plan.coachName ? ` · de ${plan.coachName}` : '';

  const leaveButton = (label: string, confirmText: string) => (
    <button
      type="button"
      className="btn btn-secondary"
      disabled={leave.isPending}
      onClick={async () => {
        if (
          !(await confirmAction({
            title: 'Quitar programa',
            description: confirmText,
            confirmLabel: 'Quitar programa',
            destructive: true,
          }))
        )
          return;
        leave.mutate(plan.assignmentId, {
          onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo quitar el programa')),
        });
      }}
    >
      {label}
    </button>
  );

  return (
    <article className="card flex flex-col gap-3">
      <header className="flex items-start justify-between gap-3">
        {/* The day leads, weekday and session in one title; the block and its coach follow in grey,
            in plain case, so the line stays short. «Hoy» would say the title twice. */}
        <div className="min-w-0 flex flex-col">
          {plan.phase === 'UPCOMING' && (
            <h2 className="text-lg font-bold text-white">
              {/* With a week already running this one is what follows it, not the start of it all. */}
              {running ? 'Empieza' : 'Tu programa empieza'} el{' '}
              {formatCoachDate(plan.startDate).replace(` ${new Date().getFullYear()}`, '')}
            </h2>
          )}
          {plan.phase === 'ACTIVE' && plan.day && (
            <h2 className="text-lg font-bold text-white truncate">
              {plan.dayIndex != null && `${WEEKDAY_LABELS[plan.dayIndex - 1]} · `}
              {plan.day.name}
            </h2>
          )}
          <p className="text-sm m-0" style={{ color: 'var(--text-secondary)' }}>
            {/* Today and the next week are titled already; only a finished block needs saying so. */}
            {plan.phase === 'FINISHED' ? `${PHASE_LABEL[plan.phase]} · ` : ''}
            {programTitle(plan.programName)}
            {byCoach}
          </p>
        </div>
        {plan.phase === 'ACTIVE' && plan.week != null && (plan.weeks ?? 1) > 1 && (
          <span className="text-sm whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
            Semana {plan.week} de {plan.weeks}
          </span>
        )}
      </header>
      {plan.programNotes && (
        <p className="text-sm whitespace-pre-wrap">
          <strong>Indicaciones del entrenador:</strong> {plan.programNotes}
        </p>
      )}

      {plan.phase === 'UPCOMING' && more > 0 && (
        <p className="text-sm m-0" style={{ color: 'var(--text-secondary)' }}>
          {more === 1 ? 'Y 1 semana más preparada' : `Y ${more} semanas más preparadas`} por tu
          entrenador.
        </p>
      )}

      {plan.phase === 'FINISHED' && (
        <div className="flex items-center justify-between gap-3">
          <p style={{ color: 'var(--text-secondary)' }}>Has completado todas las semanas.</p>
          {leaveButton(
            'Quitar',
            `¿Quitar «${programTitle(plan.programName)}» de Hoy? Seguirás teniéndolo guardado.`,
          )}
        </div>
      )}

      {plan.phase === 'ACTIVE' && !plan.day && (
        <p style={{ color: 'var(--text-secondary)' }}>Hoy es día de descanso.</p>
      )}

      {plan.phase === 'ACTIVE' && plan.day && (
        <>
          {plan.day.notes && <p className="text-sm text-white">{plan.day.notes}</p>}
          <ol className="flex flex-col gap-1">
            {plan.day.exercises.map((e, i) => {
              return (
                <li key={i} className="text-sm">
                  <span className="text-white font-semibold">
                    {e.exerciseName ?? exerciseName(e.exerciseId)}
                  </span>{' '}
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <PrescriptionSummary exercise={e} />
                  </div>
                </li>
              );
            })}
          </ol>
          {plan.completedWorkoutId ? (
            <p
              className="flex items-center gap-2 text-sm"
              style={{ color: 'var(--success, #22c55e)' }}
            >
              <Check size={16} aria-hidden /> Ya has registrado el entreno de hoy.
            </p>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => startFromProgramDay(toPrescribedDay(plan.day!))}
            >
              <Play size={16} aria-hidden /> Empezar entreno pautado
            </button>
          )}
        </>
      )}

      {plan.phase === 'ACTIVE' && plan.otherDays.length > 0 && (
        <details>
          <summary className="text-sm cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            Hacer otro día de esta semana
          </summary>
          <ul className="flex flex-col gap-2 mt-2">
            {plan.otherDays.map((day) => {
              const label = `${day.name} (${WEEKDAY_LABELS[day.dayIndex - 1].toLowerCase()})`;
              return (
                <li key={day.id}>
                  <button
                    type="button"
                    className="btn btn-secondary w-full justify-start"
                    aria-label={`Empezar ${label}`}
                    onClick={() => startFromProgramDay(toPrescribedDay(day))}
                  >
                    <Play size={16} aria-hidden /> {label}
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {plan.phase === 'ACTIVE' && plan.day && (
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <CalendarCheck size={14} aria-hidden />
          <span>Si cambias ejercicios o series, quedará como «pautado modificado».</span>
        </div>
      )}
    </article>
  );
}
