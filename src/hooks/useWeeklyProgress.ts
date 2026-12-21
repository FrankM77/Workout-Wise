import { useMemo } from 'react';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { isInCurrentWeek } from '@/utils/dateUtils';

export function useWeeklyProgress() {
  const history = useWorkoutStore((s) => s.history);
  const trainingFrequency = useWorkoutStore((s) => s.plan.trainingFrequency);

  return useMemo(() => {
    const thisWeekWorkouts = history.filter((w) => isInCurrentWeek(w.dateISO));
    const uniqueDaysThisWeek = new Set(thisWeekWorkouts.map((w) => w.dateISO)).size;
    const completedThisWeek = Math.max(uniqueDaysThisWeek, thisWeekWorkouts.length > 0 ? 1 : 0);
    const totalCompleted = history.length;
    const progressPct = Math.min(100, Math.round((completedThisWeek / Math.max(1, trainingFrequency)) * 100));
    const currentDayNumber = Math.min(trainingFrequency, completedThisWeek + 1);

    return {
      completedThisWeek,
      trainingFrequency,
      totalCompleted,
      progressPct,
      currentDayNumber,
      thisWeekWorkouts,
    };
  }, [history, trainingFrequency]);
}
