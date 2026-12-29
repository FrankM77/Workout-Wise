import { EXERCISE_MAP } from '@/data/exercises';
import { LOCATION_META } from '@/data/metadata';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { computeProgressionFromEffort } from '@/engine/workoutGenerator';
import type { ActiveWorkout } from '@/models/types';
import {
  saveActiveWorkoutToCloud,
  saveProgressionsToCloud,
} from '@/services/workoutSyncService';
import { getDailyReadinessForDate, runCloudWrite } from '@/stores/slices/storeHelpers';
import type {
  InitialStoreSeed,
  ProgressionSlice,
  WorkoutSliceCreator,
} from '@/stores/slices/types';

export function createProgressionSlice(
  initial: InitialStoreSeed,
): WorkoutSliceCreator<ProgressionSlice> {
  return (set, get) => ({
    progressions: initial.progressions,

    submitExerciseEffort: (instanceId, effortRating) => {
      const { activeWorkout, progressions, history, plan, activeUid } = get();
      const target = activeWorkout.exercises.find((e) => e.instanceId === instanceId);
      if (!target) return;

      const nowISO = new Date().toISOString();
      const def = EXERCISE_MAP[target.exerciseId];
      const nextProgressions = { ...progressions };
      let nextNote = target.adaptationNote;

      if (def) {
        const recovery = computeRecoverySummary(
          history,
          plan.workoutFormat,
          new Date(),
          getDailyReadinessForDate(get().dailyReadinessByDate),
        );
        const updated = computeProgressionFromEffort(def, target.sets, effortRating, recovery);

        // Protect uncapped gym progression baselines from being overwritten by a hotel/home weight cap
        const doneSets = target.sets.filter((s) => s.completed);
        const refSets = doneSets.length > 0 ? doneSets : target.sets;
        const topLoggedWeight = refSets.reduce((max, s) => Math.max(max, s.actualWeightLb), 0);
        const prevProgression = progressions[def.id];
        const uncappedBaseline =
          prevProgression?.recommendedWeightLb ?? def.defaultWeightLb[plan.experience];

        if (
          def.trackingType === 'weight_reps' &&
          typeof target.locationCapLb === 'number' &&
          topLoggedWeight <= target.locationCapLb &&
          updated.recommendedWeightLb < uncappedBaseline
        ) {
          const locLabel = LOCATION_META[activeWorkout.locationId].label;
          nextProgressions[def.id] = {
            ...updated,
            recommendedWeightLb: uncappedBaseline,
            recommendedReps: prevProgression?.recommendedReps ?? updated.recommendedReps,
            lastNote: `Effort ${effortRating}/10 at ${locLabel} (${target.locationCapLb} lb cap) — preserved your ${uncappedBaseline} lb target for uncapped locations.`,
          };
        } else {
          nextProgressions[def.id] = updated;
        }
        nextNote = nextProgressions[def.id].lastNote;
      }

      const exercises = activeWorkout.exercises.map((ex) =>
        ex.instanceId === instanceId
          ? { ...ex, effortRating, adaptationNote: nextNote }
          : ex,
      );

      const updatedWorkout: ActiveWorkout = {
        ...activeWorkout,
        exercises,
        updatedAt: nowISO,
      };

      set({
        activeWorkout: updatedWorkout,
        progressions: nextProgressions,
        toastMessage: `Effort ${effortRating}/10 saved — future targets updated.`,
      });

      if (activeUid) {
        runCloudWrite(async () => {
          await saveActiveWorkoutToCloud(activeUid, updatedWorkout);
          await saveProgressionsToCloud(activeUid, nextProgressions);
        });
      }
    },
  });
}
