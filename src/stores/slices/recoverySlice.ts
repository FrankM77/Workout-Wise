import { EXERCISE_MAP } from '@/data/exercises';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { buildWorkoutExercise, generateAdaptiveWorkout } from '@/engine/workoutGenerator';
import type { ActiveWorkout, DailyReadinessRating } from '@/models/types';
import { saveActiveWorkoutToCloud } from '@/services/workoutSyncService';
import { runCloudWrite } from '@/stores/slices/storeHelpers';
import type { RecoverySlice, WorkoutSliceCreator } from '@/stores/slices/types';
import { getLocalDateISO } from '@/utils/dateUtils';

export function createRecoverySlice(): WorkoutSliceCreator<RecoverySlice> {
  return (set, get) => ({
    dailyReadinessByDate: {},

    setDailyReadinessRating: (rating, dateISO, options) => {
      const now = new Date();
      const nowISO = now.toISOString();
      const todayISO = getLocalDateISO(now);
      const targetDate = dateISO ?? todayISO;
      const {
        dailyReadinessByDate,
        focusOverride,
        activeWorkout,
        history,
        plan,
        progressions,
        variationSeed,
        locationInventory,
        customEquipment,
        activeUid,
      } = get();

      const nextByDate: Record<string, DailyReadinessRating> = {
        ...(dailyReadinessByDate ?? {}),
        [targetDate]: rating,
      };

      const hasLoggedWork =
        Boolean(activeWorkout.startedAt) ||
        activeWorkout.exercises.some((ex) => ex.sets.some((s) => s.completed));

      let nextWorkout: ActiveWorkout | null = null;
      if (targetDate === todayISO && !hasLoggedWork) {
        const recovery = computeRecoverySummary(history, plan.workoutFormat, now, rating);
        const generated = generateAdaptiveWorkout({
          plan,
          recovery,
          progressions,
          locationInventory,
          customEquipment,
          overrideFocus: focusOverride ?? undefined,
          variationSeed,
          now,
        });

        // Preserve any pre-start manual swaps on the same focus while still applying updated readiness scaling
        const mergedExercises =
          generated.title === activeWorkout.title
            ? generated.exercises.map((genEx, idx) => {
                const prevSlot = activeWorkout.exercises[idx];
                if (!prevSlot?.isCustomSwap) return genEx;
                const swapDef = EXERCISE_MAP[prevSlot.exerciseId];
                if (!swapDef) return genEx;
                return {
                  ...buildWorkoutExercise({
                    exercise: swapDef,
                    plan,
                    progressions,
                    locationId: generated.locationId,
                    locationInventory,
                    recovery,
                    plannedSetsOverride: Math.max(1, prevSlot.sets.length),
                    instanceId: prevSlot.instanceId,
                  }),
                  isCustomSwap: true,
                };
              })
            : generated.exercises;

        const reconciledGenerated: ActiveWorkout = {
          ...generated,
          exercises: mergedExercises,
        };

        nextWorkout = options?.startSession
          ? { ...reconciledGenerated, startedAt: nowISO, updatedAt: nowISO }
          : reconciledGenerated;
      } else if (options?.startSession && !activeWorkout.startedAt) {
        nextWorkout = { ...activeWorkout, startedAt: nowISO, updatedAt: nowISO };
      }

      set({
        dailyReadinessByDate: nextByDate,
        ...(nextWorkout ? { activeWorkout: nextWorkout } : {}),
      });

      if (activeUid && nextWorkout) {
        const workoutToSave = nextWorkout;
        runCloudWrite(() => saveActiveWorkoutToCloud(activeUid, workoutToSave));
      }
    },
  });
}
