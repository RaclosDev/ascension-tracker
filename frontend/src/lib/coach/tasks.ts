import type { CoachRow } from './workspace';
import { parseISO } from 'date-fns';
import { signalText, type ClientStatus, type StatusSignal } from './clientStatus';
import { weekDate } from './weeks';
import { who } from '@/lib/coach/who';

export interface CoachTask {
  id: string;
  title: string;
  detail: string;
  section: string;
  owner: 'coach' | 'client';
  /** A page of the athlete's of its own, when the task is not in a section. */
  path?: string;
}

/** Where the last thing they logged is: that session's week, or that week of weight, steps and food. */
function lastRecordPath(status: ClientStatus | undefined): string {
  const { lastActivity, lastWorkout } = status ?? {};
  if (!lastActivity) return 'registro';
  const page = lastWorkout === lastActivity ? 'entrenos' : 'registro';
  return `${page}?semana=${weekDate(parseISO(lastActivity))}`;
}

/** The address of a task, keeping the list it was opened from. */
export function taskHref(
  linkId: string,
  task: Pick<CoachTask, 'path' | 'section'>,
  href: (linkId: string, section: string) => string,
): string {
  if (!task.path) return href(linkId, task.section);
  const list = new URLSearchParams(href(linkId, task.section).split('?')[1]).get('lista');
  return `/entrenador/atletas/${encodeURIComponent(linkId)}/${task.path}${list ? `${task.path.includes('?') ? '&' : '?'}lista=${encodeURIComponent(list)}` : ''}`;
}

function signalSection(signal: StatusSignal): string {
  switch (signal.reason) {
    case 'NO_PROGRAM':
      return 'semana';
    case 'NO_NUTRITION_PLAN':
      return 'pauta';
    case 'FEW_FOOD_LOGS':
      return 'nutricion';
    case 'WEIGHT_STALLED':
      return 'progreso';
    case 'CHECKIN_MISSING':
      return 'revisiones';
    default:
      return 'progreso';
  }
}

export function clientTasks({ link, status }: CoachRow): CoachTask[] {
  const tasks: CoachTask[] = [];
  if ((status?.pendingReplies ?? 0) > 0)
    tasks.push({
      id: 'reply',
      title: 'Responder seguimiento',
      detail: `${status?.pendingReplies} por responder`,
      section: 'revisiones',
      owner: 'coach',
    });
  if (link.followup?.schedule.paused) return tasks;
  if (!link.setup)
    return [
      ...tasks,
      {
        id: 'setup',
        title: 'Configurar servicio',
        detail: 'Falta concretar el trabajo acordado.',
        section: 'gestion',
        owner: 'coach',
      },
    ];
  if (!link.setup.reviewed)
    tasks.push({
      id: 'onboarding',
      title: 'Revisar incorporación',
      detail: 'Confirma el objetivo y los datos iniciales.',
      section: 'gestion',
      owner: 'coach',
    });
  const services = link.setup.services;
  const missing = [
    services.training && !link.permissions.training && 'entrenamiento',
    services.nutrition && !link.permissions.nutrition && 'nutrición',
    services.progress && !link.permissions.body && 'seguimiento corporal',
  ].filter(Boolean);
  if (missing.length)
    tasks.push({
      id: 'consent',
      title: `Confirmar permisos con el ${who.one}`,
      detail: `Falta acceso a ${missing.join(' y ')}. Solo el ${who.one} puede autorizarlo.`,
      section: 'gestion',
      owner: 'client',
    });
  for (const signal of status?.signals ?? []) {
    if (signal.reason === 'NO_PROGRAM' && (!services.training || !link.permissions.editTraining))
      continue;
    // Next week is already published: there is nothing to prepare.
    if (
      signal.reason === 'NO_PROGRAM' &&
      ['SCHEDULED', 'CHANGED'].includes(status?.nextWeekStatus ?? '')
    )
      continue;
    const draft = signal.reason === 'NO_PROGRAM' && status?.nextWeekStatus === 'DRAFT';
    if (['NO_NUTRITION_PLAN', 'FEW_FOOD_LOGS'].includes(signal.reason) && !services.nutrition)
      continue;
    if (signal.reason === 'WEIGHT_STALLED' && !services.progress) continue;
    tasks.push({
      id: signal.reason,
      title:
        signal.reason === 'NO_PROGRAM'
          ? draft
            ? 'Terminar semana'
            : 'Preparar semana'
          : signal.reason === 'NO_NUTRITION_PLAN'
            ? 'Preparar pauta nutricional'
            : signal.reason === 'CHECKIN_MISSING'
              ? 'Ver seguimiento atrasado'
              : signal.reason === 'INACTIVE'
                ? 'Ver su último registro'
                : signal.reason === 'FEW_FOOD_LOGS'
                  ? 'Revisar registro de comida'
                  : 'Revisar evolución del peso',
      detail: draft ? 'Borrador sin publicar' : signalText(signal),
      ...(signal.reason === 'INACTIVE' && { path: lastRecordPath(status) }),
      section: signalSection(signal),
      owner: signal.reason === 'CHECKIN_MISSING' ? 'client' : 'coach',
    });
  }
  return tasks;
}
