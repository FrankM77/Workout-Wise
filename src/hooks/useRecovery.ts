import { useMemo } from 'react';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { useWorkoutStore } from '@/stores/useWorkoutStore';

/**
 * Computes estimated muscle readiness exclusively from completed workouts in history.
 * In-progress sets and effort ratings remain isolated until the user finishes the workout.
 */
export function useRecovery() {
  const history = useWorkoutStore((s) => s.history);
  const workoutFormat = useWorkoutStore((s) => s.plan.workoutFormat);

  return useMemo(
    () => computeRecoverySummary(history, workoutFormat),
    [history, workoutFormat],
  );
}
