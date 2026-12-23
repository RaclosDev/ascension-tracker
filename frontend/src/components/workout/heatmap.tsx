import { format } from 'date-fns';
import { ActivityCalendar } from '@/components/ui/ActivityCalendar';
import { useMounted } from '@/hooks/use-mounted';
import { formatVolume, sessionVolume } from '@/lib/workout/format';
import type { RecentWorkout } from '@/lib/workout/types';

/** Each day trained, darker the more kilos it moved; cardio and bodyweight move none and count as well. */
export function ActivityHeatmap({ history }: { history: RecentWorkout[] }) {
  const mounted = useMounted();
  if (!mounted) return <div className="h-[200px]" />;

  const volumeByDay = new Map<string, number>();
  for (const { startedAt, exercises } of history) {
    if (!exercises.some((exercise) => exercise.sets.some((set) => set.completed))) continue;
    const day = format(startedAt, 'yyyy-MM-dd');
    volumeByDay.set(day, (volumeByDay.get(day) ?? 0) + sessionVolume(exercises));
  }

  return (
    <ActivityCalendar
      values={volumeByDay}
      formatValue={(volume) => (volume > 0 ? formatVolume(volume) : 'Entreno')}
    />
  );
}
