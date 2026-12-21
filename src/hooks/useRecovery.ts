import { useMemo } from 'react';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { useWorkoutStore } from '@/stores/useWorkoutStore';

export function useRecovery() {
  const history = useWorkoutStore((s) => s.history);
  const workoutFormat = useWorkoutStore((s) => s.plan.workoutFormat);

  return useMemo(
    () => computeRecoverySummary(history, workoutFormat),
    [history, workoutFormat],
  );
}
