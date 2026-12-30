import { EXERCISE_MAP } from '@/data/exercises';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { buildWorkoutExercise, generateAdaptiveWorkout } from '@/engine/workoutGenerator';
import { buildDerivedRecoverySnapshot } from '@/mappers/firestoreMappers';
import type {
  ActiveWorkout,
  CompletedSetRecord,
  CompletedWorkout,
  CompletedWorkoutExercise,
  PlanSettings,
} from '@/models/types';
import {
  commitCompletedWorkoutBatch,
  saveActiveWorkoutToCloud,
  savePlanToCloud,
} from '@/services/workoutSyncService';
import {
  DEFAULT_REST_TIMER,
  getDailyReadinessForDate,
  runCloudWrite,
} from '@/stores/slices/storeHelpers';
import type {
  InitialStoreSeed,
  SessionSlice,
  WorkoutSliceCreator,
} from '@/stores/slices/types';
import { getLocalDateISO } from '@/utils/dateUtils';

export function createSessionSlice(
  initial: InitialStoreSeed,
): WorkoutSliceCreator<SessionSlice> {
  return (set, get) => ({
    activeWorkout: initial.activeWorkout,
    history: initial.history,
    focusOverride: null,
    variationSeed: 0,

    restTimer: DEFAULT_REST_TIMER,
    plateCalcOpen: false,
    plateCalcWeightLb: 135,
    toastMessage: null,

    regenerateWorkout: (overrideFocus) => {
      const {
        plan,
        history,
        progressions,
        variationSeed,
        locationInventory,
        customEquipment,
        dailyReadinessByDate,
        activeUid,
      } = get();
      const nextSeed = overrideFocus ? variationSeed : variationSeed + 1;
      const recovery = computeRecoverySummary(
        history,
        plan.workoutFormat,
        new Date(),
        getDailyReadinessForDate(dailyReadinessByDate),
      );
      const nextWorkout = generateAdaptiveWorkout({
        plan,
        recovery,
        progressions,
        locationInventory,
        customEquipment,
        overrideFocus,
        variationSeed: nextSeed,
      });
      set({
        variationSeed: nextSeed,
        focusOverride: overrideFocus ?? null,
        activeWorkout: nextWorkout,
        toastMessage: overrideFocus
          ? `Generated ${overrideFocus} session for your setup.`
          : 'Refreshed today’s workout.',
      });
      if (activeUid) {
        runCloudWrite(() => saveActiveWorkoutToCloud(activeUid, nextWorkout));
      }
    },

    startWorkout: () => {
      const active = get().activeWorkout;
      if (active.startedAt) return;
      const nowISO = new Date().toISOString();
      const updated: ActiveWorkout = {
        ...active,
        startedAt: nowISO,
        updatedAt: nowISO,
      };
      set({ activeWorkout: updated });
      const uid = get().activeUid;
      if (uid) {
        runCloudWrite(() => saveActiveWorkoutToCloud(uid, updated));
      }
    },

    updateSetValues: (instanceId, setNumber, reps, weightLb) => {
      const active = get().activeWorkout;
      const nowISO = new Date().toISOString();
      const exercises = active.exercises.map((ex) => {
        if (ex.instanceId !== instanceId) return ex;
        return {
          ...ex,
          sets: ex.sets.map((s) =>
            s.setNumber === setNumber
              ? { ...s, actualReps: Math.max(0, reps), actualWeightLb: Math.max(0, weightLb) }
              : s,
          ),
        };
      });
      const updated: ActiveWorkout = { ...active, exercises, updatedAt: nowISO };
      set({ activeWorkout: updated });
    },

    logSet: (instanceId, setNumber, reps, weightLb) => {
      const active = get().activeWorkout;
      let allSetsCompleted = false;
      const nowISO = new Date().toISOString();

      const exercises = active.exercises.map((ex) => {
        if (ex.instanceId !== instanceId) return ex;
        const updatedSets = ex.sets.map((s) =>
          s.setNumber === setNumber
            ? {
                ...s,
                actualReps: Math.max(0, reps),
                actualWeightLb: Math.max(0, weightLb),
                completed: true,
                completedAt: nowISO,
              }
            : s,
        );
        const propagatedSets = updatedSets.map((s) =>
          s.setNumber > setNumber && !s.completed
            ? { ...s, actualReps: Math.max(0, reps), actualWeightLb: Math.max(0, weightLb) }
            : s,
        );
        allSetsCompleted = propagatedSets.every((s) => s.completed);
        return { ...ex, sets: propagatedSets };
      });

      const updatedWorkout: ActiveWorkout = {
        ...active,
        startedAt: active.startedAt ?? nowISO,
        updatedAt: nowISO,
        exercises,
      };

      set({ activeWorkout: updatedWorkout });

      // Persist active workout optimistically without touching completed workouts or Recovery
      const uid = get().activeUid;
      if (uid) {
        runCloudWrite(() => saveActiveWorkoutToCloud(uid, updatedWorkout));
      }

      return { allSetsCompleted };
    },

    removeSet: (instanceId, setNumber) => {
      const active = get().activeWorkout;
      const target = active.exercises.find((ex) => ex.instanceId === instanceId);
      if (!target || target.sets.length <= 1) {
        return { removed: false, allSetsCompleted: false };
      }
      if (!target.sets.some((s) => s.setNumber === setNumber)) {
        return { removed: false, allSetsCompleted: false };
      }

      let allSetsCompleted = false;
      const nowISO = new Date().toISOString();

      const exercises = active.exercises.map((ex) => {
        if (ex.instanceId !== instanceId) return ex;
        const remaining = ex.sets
          .filter((s) => s.setNumber !== setNumber)
          .map((s, idx) => ({ ...s, setNumber: idx + 1 }));
        allSetsCompleted = remaining.length > 0 && remaining.every((s) => s.completed);
        return {
          ...ex,
          plannedSets: remaining.length,
          sets: remaining,
        };
      });

      const updatedWorkout: ActiveWorkout = {
        ...active,
        updatedAt: nowISO,
        exercises,
      };

      set({ activeWorkout: updatedWorkout });

      const uid = get().activeUid;
      if (uid) {
        runCloudWrite(() => saveActiveWorkoutToCloud(uid, updatedWorkout));
      }

      return { removed: true, allSetsCompleted };
    },

    replaceExercise: (instanceId, newExerciseId, options) => {
      const { activeWorkout, plan, progressions, locationInventory, activeUid } = get();
      const targetIndex = activeWorkout.exercises.findIndex((ex) => ex.instanceId === instanceId);
      if (targetIndex === -1) {
        return { replaced: false, reason: 'not_found' };
      }

      const existing = activeWorkout.exercises[targetIndex];
      const nextDef = EXERCISE_MAP[newExerciseId];
      if (!nextDef) {
        return { replaced: false, reason: 'not_found' };
      }
      if (existing.exerciseId === newExerciseId) {
        return { replaced: false, reason: 'same_exercise' };
      }

      const hasCompletedSets = existing.sets.some((s) => s.completed);
      if (hasCompletedSets && !options?.allowDiscardCompleted) {
        return { replaced: false, reason: 'has_completed_sets' };
      }

      const nowISO = new Date().toISOString();
      const replacement = {
        ...buildWorkoutExercise({
          exercise: nextDef,
          plan,
          progressions,
          locationId: activeWorkout.locationId,
          locationInventory,
          plannedSetsOverride: Math.max(1, existing.sets.length),
          instanceId: existing.instanceId,
        }),
        isCustomSwap: true,
      };

      const exercises = activeWorkout.exercises.map((ex, idx) =>
        idx === targetIndex ? replacement : ex,
      );

      const updatedWorkout: ActiveWorkout = {
        ...activeWorkout,
        updatedAt: nowISO,
        exercises,
      };

      set({
        activeWorkout: updatedWorkout,
        toastMessage: `Swapped in ${nextDef.name}.`,
      });

      if (activeUid) {
        runCloudWrite(() => saveActiveWorkoutToCloud(activeUid, updatedWorkout));
      }

      return { replaced: true };
    },

    replacePlanExercise: (slotIndex, newExerciseId) => {
      const { activeWorkout, plan, progressions, locationInventory, activeUid } = get();
      if (slotIndex < 0 || slotIndex >= activeWorkout.exercises.length) {
        return { replaced: false, reason: 'not_found' };
      }

      const existing = activeWorkout.exercises[slotIndex];
      const nextDef = EXERCISE_MAP[newExerciseId];
      if (!nextDef) {
        return { replaced: false, reason: 'not_found' };
      }
      if (existing.exerciseId === newExerciseId) {
        return { replaced: false, reason: 'same_exercise' };
      }

      if (existing.sets.some((s) => s.completed)) {
        return { replaced: false, reason: 'has_completed_sets' };
      }

      const nowISO = new Date().toISOString();
      const focus = activeWorkout.title;
      const nextFocusOverrides: Record<string, string> = {
        ...(plan.exerciseSlotOverrides?.[focus] ?? {}),
        [String(slotIndex)]: newExerciseId,
      };
      const nextPlan: PlanSettings = {
        ...plan,
        exerciseSlotOverrides: {
          ...(plan.exerciseSlotOverrides ?? {}),
          [focus]: nextFocusOverrides,
        },
        updatedAt: nowISO,
      };

      const replacement = buildWorkoutExercise({
        exercise: nextDef,
        plan: nextPlan,
        progressions,
        locationId: activeWorkout.locationId,
        locationInventory,
        plannedSetsOverride: Math.max(1, existing.sets.length),
        instanceId: existing.instanceId,
      });

      const exercises = activeWorkout.exercises.map((ex, idx) =>
        idx === slotIndex ? replacement : ex,
      );

      const updatedWorkout: ActiveWorkout = {
        ...activeWorkout,
        updatedAt: nowISO,
        exercises,
      };

      set({
        plan: nextPlan,
        hasUserCustomizedPlan: true,
        activeWorkout: updatedWorkout,
        toastMessage: `Updated ${focus} plan slot to ${nextDef.name}.`,
      });

      if (activeUid) {
        runCloudWrite(async () => {
          await savePlanToCloud(activeUid, nextPlan);
          await saveActiveWorkoutToCloud(activeUid, updatedWorkout);
        });
      }

      return { replaced: true };
    },

    clearPlanExerciseOverrides: (focus) => {
      const {
        plan,
        history,
        progressions,
        variationSeed,
        locationInventory,
        customEquipment,
        dailyReadinessByDate,
        focusOverride,
        activeWorkout,
        activeUid,
      } = get();

      const currentOverrides = plan.exerciseSlotOverrides;
      if (!currentOverrides) return;

      const nowISO = new Date().toISOString();
      const nextOverrides = { ...currentOverrides };
      if (focus) {
        delete nextOverrides[focus];
      } else {
        for (const key of Object.keys(nextOverrides)) {
          delete nextOverrides[key as keyof typeof nextOverrides];
        }
      }

      const hasRemaining = Object.keys(nextOverrides).length > 0;
      const nextPlan: PlanSettings = {
        ...plan,
        exerciseSlotOverrides: hasRemaining ? nextOverrides : undefined,
        updatedAt: nowISO,
      };

      const hasLoggedWork =
        Boolean(activeWorkout.startedAt) ||
        activeWorkout.exercises.some((ex) => ex.sets.some((s) => s.completed));

      let nextWorkout = activeWorkout;
      if (!hasLoggedWork) {
        const recovery = computeRecoverySummary(
          history,
          nextPlan.workoutFormat,
          new Date(),
          getDailyReadinessForDate(dailyReadinessByDate),
        );
        nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions,
          locationInventory,
          customEquipment,
          overrideFocus: focusOverride ?? undefined,
          variationSeed,
        });
      }

      set({
        plan: nextPlan,
        activeWorkout: nextWorkout,
        toastMessage: 'Restored adaptive exercise lineup.',
      });

      if (activeUid) {
        runCloudWrite(async () => {
          await savePlanToCloud(activeUid, nextPlan);
          if (!hasLoggedWork) {
            await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          }
        });
      }
    },

    toggleSetCompleteQuick: (instanceId) => {
      const active = get().activeWorkout;
      const nowISO = new Date().toISOString();
      const exercises = active.exercises.map((ex) => {
        if (ex.instanceId !== instanceId) return ex;
        const allDone = ex.sets.every((s) => s.completed);
        const nextSets = ex.sets.map((s) => ({
          ...s,
          completed: !allDone,
          completedAt: !allDone ? nowISO : undefined,
        }));
        return { ...ex, sets: nextSets };
      });

      const updatedWorkout: ActiveWorkout = {
        ...active,
        startedAt: active.startedAt ?? nowISO,
        updatedAt: nowISO,
        exercises,
      };

      set({ activeWorkout: updatedWorkout });
      const uid = get().activeUid;
      if (uid) {
        runCloudWrite(() => saveActiveWorkoutToCloud(uid, updatedWorkout));
      }
    },

    completeWorkout: (expectedWorkoutId) => {
      const {
        activeWorkout,
        history,
        plan,
        progressions,
        variationSeed,
        locationInventory,
        customEquipment,
        activeUid,
      } = get();

      // Guard against duplicate completion of the same workout (stale reference or double-tap)
      const targetId = expectedWorkoutId ?? activeWorkout.id;
      if (expectedWorkoutId && activeWorkout.id !== expectedWorkoutId) {
        return null;
      }
      if (history.some((w) => w.sourceWorkoutId === targetId || w.id === targetId)) {
        return null;
      }

      const now = new Date();
      const nowISO = now.toISOString();
      const completedExercises: CompletedWorkoutExercise[] = [];
      let totalVolumeLb = 0;
      const efforts: number[] = [];

      for (const ex of activeWorkout.exercises) {
        const doneSets = ex.sets.filter((s) => s.completed);
        if (doneSets.length === 0) continue; // Exclude skipped/uncompleted exercises

        const completedSets: CompletedSetRecord[] = doneSets.map((s) => ({
          setNumber: s.setNumber,
          actualReps: s.actualReps,
          actualWeightLb: s.actualWeightLb,
          completed: true,
          completedAt: s.completedAt ?? nowISO,
        }));

        const totalReps = completedSets.reduce((sum, s) => sum + s.actualReps, 0);
        const topWeightLb = completedSets.reduce((max, s) => Math.max(max, s.actualWeightLb), 0);
        const volumeLb =
          ex.trackingType === 'weight_reps'
            ? completedSets.reduce((sum, s) => sum + s.actualReps * s.actualWeightLb, 0)
            : 0;

        totalVolumeLb += volumeLb;
        if (ex.effortRating !== null) efforts.push(ex.effortRating);

        completedExercises.push({
          exerciseId: ex.exerciseId,
          name: ex.name,
          trackingType: ex.trackingType,
          setsCompleted: completedSets.length,
          totalReps,
          topWeightLb,
          volumeLb,
          effortRating: ex.effortRating,
          completedSets,
        });
      }

      if (completedExercises.length === 0) {
        set({ toastMessage: 'Log at least one set before finishing your workout.' });
        return null;
      }

      const elapsedMinutes = activeWorkout.startedAt
        ? Math.max(
            15,
            Math.round((now.getTime() - new Date(activeWorkout.startedAt).getTime()) / 60000),
          )
        : activeWorkout.estimatedMinutes;

      const durationMinutes =
        elapsedMinutes < 18 ? activeWorkout.estimatedMinutes : elapsedMinutes;

      const completed: CompletedWorkout = {
        id: activeWorkout.id,
        sourceWorkoutId: activeWorkout.id,
        title: activeWorkout.title,
        completedAt: nowISO,
        dateISO: getLocalDateISO(now),
        durationMinutes,
        totalVolumeLb: Math.round(totalVolumeLb),
        exerciseCount: completedExercises.length,
        locationId: activeWorkout.locationId,
        averageEffort:
          efforts.length > 0
            ? Math.round((efforts.reduce((a, b) => a + b, 0) / efforts.length) * 10) / 10
            : null,
        exercises: completedExercises,
      };

      const nextHistory = [completed, ...history];
      const nextSeed = variationSeed + 1;
      const nextRecovery = computeRecoverySummary(
        nextHistory,
        plan.workoutFormat,
        now,
        getDailyReadinessForDate(get().dailyReadinessByDate, now),
      );
      const derivedSnapshot = buildDerivedRecoverySnapshot(nextRecovery, completed.id, nowISO);
      const nextWorkout = generateAdaptiveWorkout({
        plan,
        recovery: nextRecovery,
        progressions,
        locationInventory,
        customEquipment,
        variationSeed: nextSeed,
        now,
      });

      set({
        history: nextHistory,
        activeWorkout: nextWorkout,
        focusOverride: null,
        variationSeed: nextSeed,
        toastMessage: `${completed.title} completed — muscle recovery updated.`,
      });

      if (activeUid) {
        runCloudWrite(() =>
          commitCompletedWorkoutBatch({
            uid: activeUid,
            completedWorkout: completed,
            recoverySnapshot: derivedSnapshot,
            progressions,
            nextActiveWorkout: nextWorkout,
          }),
        );
      }

      return completed;
    },

    openRestTimer: (seconds, exerciseName, autoStart = false) => {
      const current = get().restTimer;
      if (seconds && (!current.isRunning || autoStart)) {
        const now = Date.now();
        set({
          restTimer: {
            isOpen: true,
            isRunning: autoStart,
            totalSeconds: seconds,
            remainingSeconds: seconds,
            endTimestamp: autoStart ? now + seconds * 1000 : null,
            exerciseName: exerciseName ?? current.exerciseName,
          },
        });
      } else {
        set({
          restTimer: {
            ...current,
            isOpen: true,
            exerciseName: exerciseName ?? current.exerciseName,
          },
        });
      }
    },

    closeRestTimer: () => {
      set({ restTimer: { ...get().restTimer, isOpen: false } });
    },

    startRestTimer: (seconds) => {
      const current = get().restTimer;
      const target =
        seconds ??
        (current.remainingSeconds > 0 ? current.remainingSeconds : current.totalSeconds);
      const total = seconds ?? current.totalSeconds;
      set({
        restTimer: {
          ...current,
          isRunning: true,
          totalSeconds: total,
          remainingSeconds: target,
          endTimestamp: Date.now() + target * 1000,
        },
      });
    },

    pauseRestTimer: () => {
      const current = get().restTimer;
      const remaining = current.endTimestamp
        ? Math.max(0, Math.ceil((current.endTimestamp - Date.now()) / 1000))
        : current.remainingSeconds;
      set({
        restTimer: {
          ...current,
          isRunning: false,
          remainingSeconds: remaining,
          endTimestamp: null,
        },
      });
    },

    resetRestTimer: () => {
      const current = get().restTimer;
      set({
        restTimer: {
          ...current,
          isRunning: false,
          remainingSeconds: current.totalSeconds,
          endTimestamp: null,
        },
      });
    },

    adjustRestTimer: (deltaSeconds) => {
      const current = get().restTimer;
      const nextRemaining = Math.max(10, Math.min(600, current.remainingSeconds + deltaSeconds));
      const nextTotal = Math.max(
        nextRemaining,
        current.totalSeconds + (current.isRunning ? 0 : deltaSeconds),
      );
      set({
        restTimer: {
          ...current,
          totalSeconds: Math.max(15, nextTotal),
          remainingSeconds: nextRemaining,
          endTimestamp: current.isRunning ? Date.now() + nextRemaining * 1000 : null,
        },
      });
    },

    tickRestTimer: () => {
      const current = get().restTimer;
      if (!current.isRunning || !current.endTimestamp) return false;
      const remaining = Math.max(0, Math.ceil((current.endTimestamp - Date.now()) / 1000));
      if (remaining <= 0) {
        set({
          restTimer: {
            ...current,
            isRunning: false,
            remainingSeconds: 0,
            endTimestamp: null,
          },
        });
        return true;
      }
      if (remaining !== current.remainingSeconds) {
        set({
          restTimer: {
            ...current,
            remainingSeconds: remaining,
          },
        });
      }
      return false;
    },

    openPlateCalc: (initialWeightLb) => {
      set({
        plateCalcOpen: true,
        plateCalcWeightLb:
          typeof initialWeightLb === 'number' && initialWeightLb > 0
            ? initialWeightLb
            : get().plateCalcWeightLb,
      });
    },

    closePlateCalc: () => set({ plateCalcOpen: false }),

    setPlateCalcWeight: (weightLb) =>
      set({ plateCalcWeightLb: Math.max(0, Math.min(1000, weightLb)) }),

    showToast: (message) => set({ toastMessage: message }),
    clearToast: () => set({ toastMessage: null }),
  });
}
