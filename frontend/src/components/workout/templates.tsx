import { useState } from 'react';
import { Play, Plus } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { defaultSets, type Template } from '@/lib/workout/types';
import '@/styles/workout-session-summary.css';
import { EmptyCard } from '@/components/workout/dashboard';
import { useExerciseMap } from '@/lib/workout/use-exercise-map';
import { QueryErrorNotice } from '@/components/QueryErrorNotice';
import { useWorkoutStore } from '@/lib/workout/store';
import { Skeleton } from '@/components/ui/skeleton';
import { ExerciseThumbs } from '@/components/workout/ExerciseThumbs';
import { TemplateSheet } from '@/components/workout/TemplateSheet';
import { TabAction } from '@/components/workout/tab-action';

import {
  isUnavailable,
  useWorkoutTemplates,
  useDeleteTemplate,
  useRecentWorkouts,
} from '@/lib/workout/api';

export default function TemplatesView() {
  const query = useWorkoutTemplates();
  const { data: templates = [], isLoading } = query;
  const { data: recentWorkouts = [] } = useRecentWorkouts(180);
  const deleteMutation = useDeleteTemplate();

  const startFromTemplate = useWorkoutStore((s) => s.startFromTemplate);
  const [deleting, setDeleting] = useState<Template | null>(null);
  // `true` is a new one; it is built here, without starting a workout.
  const [opened, setOpened] = useState<Template | true | null>(null);
  const catalog = useExerciseMap();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <TabAction>
        <button
          type="button"
          onClick={() => setOpened(true)}
          className="btn btn-primary tab-action-btn"
        >
          <Plus size={16} aria-hidden /> <span className="tab-action-label">Nueva plantilla</span>
        </button>
      </TabAction>

      {isLoading ? (
        <ul
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            padding: 0,
            margin: 0,
            listStyle: 'none',
          }}
        >
          {[1, 2, 3].map((i) => (
            <li key={i}>
              <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <Skeleton className="h-5 w-40 mb-2" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Skeleton className="h-8 w-8 rounded-full" />
                  <Skeleton className="h-8 w-8 rounded-full" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : isUnavailable(query) ? (
        <QueryErrorNotice pending={query.isFetching} retry={() => void query.refetch()} />
      ) : templates.length === 0 ? (
        <EmptyCard
          title="Sin plantillas"
          action={
            <span className="wk-inline-action">
              <button type="button" onClick={() => setOpened(true)} className="btn btn-primary">
                <Plus size={16} aria-hidden /> Nueva plantilla
              </button>
            </span>
          }
        />
      ) : (
        <ul className="wk-tpl-grid">
          {templates.map((tpl: Template) => {
            const names = tpl.exercises.map(
              (e: { exerciseId: string }) =>
                catalog.get(e.exerciseId)?.name ?? 'Ejercicio eliminado',
            );
            const count = tpl.exercises.length;
            const sets = tpl.exercises.reduce(
              (sum, e) => sum + (e.sets ?? defaultSets(e.exerciseId)),
              0,
            );
            return (
              <li key={tpl.id} className="card wk-session wk-tpl">
                <button type="button" className="wk-tpl-body" onClick={() => setOpened(tpl)}>
                  <h2 className="wk-tpl-name">{tpl.name}</h2>
                  <p className="workout-session-date">
                    {count} {count === 1 ? 'ejercicio' : 'ejercicios'} · {sets}{' '}
                    {sets === 1 ? 'serie' : 'series'}
                  </p>
                  <span className="sr-only">{names.join(', ')}</span>
                  <ExerciseThumbs ids={tpl.exercises.map((e) => e.exerciseId)} max={6} />
                </button>
                <div className="wk-session-actions">
                  <button
                    type="button"
                    onClick={() => startFromTemplate(tpl, recentWorkouts)}
                    className="btn btn-primary btn-sm wk-tpl-start"
                  >
                    <Play size={15} fill="currentColor" aria-hidden="true" />
                    Empezar
                  </button>
                </div>
              </li>
            );
          })}
          {/* On a phone the tab row has no room for the action: it closes the list instead. */}
          <li className="wk-inline-action">
            <button type="button" onClick={() => setOpened(true)} className="wk-tpl-new">
              <Plus size={16} aria-hidden /> Nueva plantilla
            </button>
          </li>
        </ul>
      )}

      {opened && (
        <TemplateSheet
          key={opened === true ? 'new' : opened.id}
          template={opened === true ? undefined : opened}
          onClose={() => setOpened(null)}
          onStart={(tpl) => startFromTemplate(tpl, recentWorkouts)}
          onDelete={setDeleting}
        />
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent className="card wk-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle className="wk-confirm-title">
              ¿Eliminar la plantilla «{deleting?.name}»?
            </AlertDialogTitle>
            <AlertDialogDescription className="wk-confirm-text">
              Los entrenamientos que hiciste con ella siguen en tu historial.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="wk-confirm-actions">
            <AlertDialogCancel className="btn btn-secondary" onClick={() => setDeleting(null)}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="btn btn-danger btn-press"
              onClick={() => {
                if (!deleting) return;
                deleteMutation.mutate(deleting.id);
                setDeleting(null);
                setOpened(null);
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
