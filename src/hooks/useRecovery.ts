import { useMemo } from 'react';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { getLocalDateISO } from '@/utils/dateUtils';

/**
 * Computes estimated muscle readiness exclusively from completed workouts in history,
 * scaled by today's optional subjective daily readiness check-in (1–5).
 * In-progress sets and effort ratings remain isolated until the user finishes the workout.
 */
export function useRecovery() {
  const history = useWorkoutStore((s) => s.history);
  const workoutFormat = useWorkoutStore((s) => s.plan.workoutFormat);
  const dailyReadinessByDate = useWorkoutStore((s) => s.dailyReadinessByDate);
  const todayISO = getLocalDateISO();
  const todayRating = dailyReadinessByDate?.[todayISO];

  return useMemo(
    () => computeRecoverySummary(history, workoutFormat, new Date(), todayRating),
    [history, workoutFormat, todayRating],
  );
}
