import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { EXERCISE_MAP } from '@/data/exercises';
import { DEFAULT_LOCATION_EQUIPMENT, LOCATION_META } from '@/data/metadata';
import {
  createSampleHistory,
  createSampleProgressions,
  DEFAULT_PLAN_SETTINGS,
} from '@/data/sampleData';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import {
  computeProgressionFromEffort,
  generateAdaptiveWorkout,
} from '@/engine/workoutGenerator';
import type {
  ActiveWorkout,
  CompletedWorkout,
  CompletedWorkoutExercise,
  EquipmentId,
  ExerciseProgression,
  LocationId,
  PlanSettings,
  RestTimerState,
  SessionFocus,
} from '@/models/types';
import { getLocalDateISO } from '@/utils/dateUtils';

interface WorkoutStoreState {
  plan: PlanSettings;
  history: CompletedWorkout[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout;
  variationSeed: number;

  // Transient UI state (excluded from localStorage persist)
  restTimer: RestTimerState;
  plateCalcOpen: boolean;
  plateCalcWeightLb: number;
  toastMessage: string | null;

  // Plan & Equipment actions
  updatePlan: (patch: Partial<PlanSettings>) => void;
  setActiveLocation: (locationId: LocationId) => void;
  toggleLocationEquipment: (locationId: LocationId, equipmentId: EquipmentId) => void;
  addCustomEquipment: (locationId: LocationId, label: string) => void;
  removeCustomEquipment: (locationId: LocationId, label: string) => void;
  resetLocationEquipment: (locationId: LocationId) => void;

  // Workout generation & execution actions
  regenerateWorkout: (overrideFocus?: SessionFocus) => void;
  startWorkout: () => void;
  updateSetValues: (
    instanceId: string,
    setNumber: number,
    reps: number,
    weightLb: number,
  ) => void;
  logSet: (
    instanceId: string,
    setNumber: number,
    reps: number,
    weightLb: number,
  ) => { allSetsCompleted: boolean };
  toggleSetCompleteQuick: (instanceId: string) => void;
  submitExerciseEffort: (instanceId: string, effortRating: number) => void;
  completeWorkout: (expectedWorkoutId?: string) => CompletedWorkout | null;

  // Utilities (Rest Timer, Plate Calc, Toast)
  openRestTimer: (seconds?: number, exerciseName?: string, autoStart?: boolean) => void;
  closeRestTimer: () => void;
  startRestTimer: (seconds?: number) => void;
  pauseRestTimer: () => void;
  resetRestTimer: () => void;
  adjustRestTimer: (deltaSeconds: number) => void;
  tickRestTimer: () => boolean; // returns true if timer just finished

  openPlateCalc: (initialWeightLb?: number) => void;
  closePlateCalc: () => void;
  setPlateCalcWeight: (weightLb: number) => void;

  showToast: (message: string) => void;
  clearToast: () => void;
  resetDemoData: () => void;
}

function createInitialState() {
  const plan = DEFAULT_PLAN_SETTINGS;
  const history = createSampleHistory();
  const progressions = createSampleProgressions();
  const recovery = computeRecoverySummary(history, plan.workoutFormat);
  const activeWorkout = generateAdaptiveWorkout({
    plan,
    recovery,
    progressions,
    variationSeed: 0,
  });
  return { plan, history, progressions, activeWorkout };
}

const initial = createInitialState();

const DEFAULT_REST_TIMER: RestTimerState = {
  isOpen: false,
  isRunning: false,
  totalSeconds: 90,
  remainingSeconds: 90,
  endTimestamp: null,
};

export const useWorkoutStore = create<WorkoutStoreState>()(
  persist(
    (set, get) => ({
      plan: initial.plan,
      history: initial.history,
      progressions: initial.progressions,
      activeWorkout: initial.activeWorkout,
      variationSeed: 0,

      restTimer: DEFAULT_REST_TIMER,
      plateCalcOpen: false,
      plateCalcWeightLb: 135,
      toastMessage: null,

      updatePlan: (patch) => {
        const nextPlan: PlanSettings = { ...get().plan, ...patch };
        const recovery = computeRecoverySummary(get().history, nextPlan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions: get().progressions,
          variationSeed: get().variationSeed,
        });
        set({
          plan: nextPlan,
          activeWorkout: nextWorkout,
          toastMessage: 'Plan updated — today’s workout adapted.',
        });
      },

      setActiveLocation: (locationId) => {
        const currentPlan = get().plan;
        if (currentPlan.activeLocation === locationId) return;
        const nextPlan: PlanSettings = {
          ...currentPlan,
          activeLocation: locationId,
        };
        const recovery = computeRecoverySummary(get().history, nextPlan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions: get().progressions,
          variationSeed: get().variationSeed,
        });
        set({
          plan: nextPlan,
          activeWorkout: nextWorkout,
          toastMessage: `Switched location — workout rebuilt for available equipment.`,
        });
      },

      toggleLocationEquipment: (locationId, equipmentId) => {
        if (locationId === 'no_equipment') return;
        const currentPlan = get().plan;
        const existing = currentPlan.locationEquipment[locationId] ?? [];
        const hasItem = existing.includes(equipmentId);
        const nextList: EquipmentId[] = hasItem
          ? existing.filter((id) => id !== equipmentId)
          : [...existing, equipmentId];

        const nextPlan: PlanSettings = {
          ...currentPlan,
          locationEquipment: {
            ...currentPlan.locationEquipment,
            [locationId]: nextList,
          },
        };

        // Regenerate today's workout if editing the currently active location
        if (currentPlan.activeLocation === locationId) {
          const recovery = computeRecoverySummary(get().history, nextPlan.workoutFormat);
          const nextWorkout = generateAdaptiveWorkout({
            plan: nextPlan,
            recovery,
            progressions: get().progressions,
            variationSeed: get().variationSeed,
          });
          set({ plan: nextPlan, activeWorkout: nextWorkout });
        } else {
          set({ plan: nextPlan });
        }
      },

      addCustomEquipment: (locationId, rawLabel) => {
        const cleaned = rawLabel.trim();
        if (!cleaned) return;
        const currentPlan = get().plan;
        const customMap = currentPlan.customEquipmentByLocation ?? {
          gym: [],
          hotel: [],
          home: [],
          no_equipment: [],
        };
        const existing = customMap[locationId] ?? [];
        if (existing.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
          return;
        }
        set({
          plan: {
            ...currentPlan,
            customEquipmentByLocation: {
              ...customMap,
              [locationId]: [...existing, cleaned],
            },
          },
          toastMessage: `Added "${cleaned}" to ${LOCATION_META[locationId].label}.`,
        });
      },

      removeCustomEquipment: (locationId, label) => {
        const currentPlan = get().plan;
        const customMap = currentPlan.customEquipmentByLocation ?? {
          gym: [],
          hotel: [],
          home: [],
          no_equipment: [],
        };
        const existing = customMap[locationId] ?? [];
        set({
          plan: {
            ...currentPlan,
            customEquipmentByLocation: {
              ...customMap,
              [locationId]: existing.filter((item) => item !== label),
            },
          },
        });
      },

      resetLocationEquipment: (locationId) => {
        const currentPlan = get().plan;
        const nextPlan: PlanSettings = {
          ...currentPlan,
          locationEquipment: {
            ...currentPlan.locationEquipment,
            [locationId]: [...DEFAULT_LOCATION_EQUIPMENT[locationId]],
          },
          customEquipmentByLocation: {
            ...(currentPlan.customEquipmentByLocation ?? {
              gym: [],
              hotel: [],
              home: [],
              no_equipment: [],
            }),
            [locationId]:
              locationId === 'no_equipment' ? ['Wall Support', 'Open Floor'] : [],
          },
        };
        if (currentPlan.activeLocation === locationId) {
          const recovery = computeRecoverySummary(get().history, nextPlan.workoutFormat);
          const nextWorkout = generateAdaptiveWorkout({
            plan: nextPlan,
            recovery,
            progressions: get().progressions,
            variationSeed: get().variationSeed,
          });
          set({
            plan: nextPlan,
            activeWorkout: nextWorkout,
            toastMessage: `Reset ${LOCATION_META[locationId].label} equipment to defaults.`,
          });
        } else {
          set({
            plan: nextPlan,
            toastMessage: `Reset ${LOCATION_META[locationId].label} equipment to defaults.`,
          });
        }
      },

      regenerateWorkout: (overrideFocus) => {
        const { plan, history, progressions, variationSeed } = get();
        const nextSeed = overrideFocus ? variationSeed : variationSeed + 1;
        const recovery = computeRecoverySummary(history, plan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan,
          recovery,
          progressions,
          overrideFocus,
          variationSeed: nextSeed,
        });
        set({
          variationSeed: nextSeed,
          activeWorkout: nextWorkout,
          toastMessage: overrideFocus
            ? `Generated ${overrideFocus} session for your setup.`
            : 'Refreshed today’s workout.',
        });
      },

      startWorkout: () => {
        const active = get().activeWorkout;
        if (active.startedAt) return;
        set({
          activeWorkout: {
            ...active,
            startedAt: new Date().toISOString(),
          },
        });
      },

      updateSetValues: (instanceId, setNumber, reps, weightLb) => {
        const active = get().activeWorkout;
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
        set({ activeWorkout: { ...active, exercises } });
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
          // Carry forward weight/reps to subsequent uncompleted sets for fast gym logging
          const propagatedSets = updatedSets.map((s) =>
            s.setNumber > setNumber && !s.completed
              ? { ...s, actualReps: Math.max(0, reps), actualWeightLb: Math.max(0, weightLb) }
              : s,
          );
          allSetsCompleted = propagatedSets.every((s) => s.completed);
          return { ...ex, sets: propagatedSets };
        });

        set({
          activeWorkout: {
            ...active,
            startedAt: active.startedAt ?? nowISO,
            exercises,
          },
        });
        return { allSetsCompleted };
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

        set({
          activeWorkout: {
            ...active,
            startedAt: active.startedAt ?? nowISO,
            exercises,
          },
        });
      },

      submitExerciseEffort: (instanceId, effortRating) => {
        const { activeWorkout, progressions, history, plan } = get();
        const target = activeWorkout.exercises.find((e) => e.instanceId === instanceId);
        if (!target) return;

        const def = EXERCISE_MAP[target.exerciseId];
        const nextProgressions = { ...progressions };
        let nextNote = target.adaptationNote;

        if (def) {
          const recovery = computeRecoverySummary(history, plan.workoutFormat);
          const updated = computeProgressionFromEffort(def, target.sets, effortRating, recovery);
          nextProgressions[def.id] = updated;
          nextNote = updated.lastNote;
        }

        const exercises = activeWorkout.exercises.map((ex) =>
          ex.instanceId === instanceId
            ? { ...ex, effortRating, adaptationNote: nextNote }
            : ex,
        );

        set({
          activeWorkout: { ...activeWorkout, exercises },
          progressions: nextProgressions,
          toastMessage: `Effort ${effortRating}/10 saved — future targets updated.`,
        });
      },

      completeWorkout: (expectedWorkoutId) => {
        const { activeWorkout, history, plan, progressions, variationSeed } = get();

        // Guard against duplicate completion of the same workout (stale reference or double-tap)
        const targetId = expectedWorkoutId ?? activeWorkout.id;
        if (expectedWorkoutId && activeWorkout.id !== expectedWorkoutId) {
          return null;
        }
        if (history.some((w) => w.sourceWorkoutId === targetId)) {
          return null;
        }

        const completedExercises: CompletedWorkoutExercise[] = [];
        let totalVolumeLb = 0;
        const efforts: number[] = [];

        for (const ex of activeWorkout.exercises) {
          const doneSets = ex.sets.filter((s) => s.completed);
          if (doneSets.length === 0) continue; // Exclude skipped/uncompleted exercises

          const totalReps = doneSets.reduce((sum, s) => sum + s.actualReps, 0);
          const topWeightLb = doneSets.reduce((max, s) => Math.max(max, s.actualWeightLb), 0);
          const volumeLb =
            ex.trackingType === 'weight_reps'
              ? doneSets.reduce((sum, s) => sum + s.actualReps * s.actualWeightLb, 0)
              : 0;

          totalVolumeLb += volumeLb;
          if (ex.effortRating !== null) efforts.push(ex.effortRating);

          completedExercises.push({
            exerciseId: ex.exerciseId,
            name: ex.name,
            trackingType: ex.trackingType,
            setsCompleted: doneSets.length,
            totalReps,
            topWeightLb,
            volumeLb,
            effortRating: ex.effortRating,
          });
        }

        if (completedExercises.length === 0) {
          set({ toastMessage: 'Log at least one set before finishing your workout.' });
          return null;
        }

        const now = new Date();
        const elapsedMinutes = activeWorkout.startedAt
          ? Math.max(
              15,
              Math.round((now.getTime() - new Date(activeWorkout.startedAt).getTime()) / 60000),
            )
          : activeWorkout.estimatedMinutes;

        // Keep realistic gym duration if user tested quickly in 1 minute
        const durationMinutes = elapsedMinutes < 18 ? activeWorkout.estimatedMinutes : elapsedMinutes;

        const completed: CompletedWorkout = {
          id: `completed-${now.getTime()}-${variationSeed}`,
          sourceWorkoutId: activeWorkout.id,
          title: activeWorkout.title,
          completedAt: now.toISOString(),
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
        const nextRecovery = computeRecoverySummary(nextHistory, plan.workoutFormat, now);
        const nextWorkout = generateAdaptiveWorkout({
          plan,
          recovery: nextRecovery,
          progressions,
          variationSeed: nextSeed,
          now,
        });

        set({
          history: nextHistory,
          activeWorkout: nextWorkout,
          variationSeed: nextSeed,
          toastMessage: `${completed.title} completed — muscle recovery updated.`,
        });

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
        const target = seconds ?? (current.remainingSeconds > 0 ? current.remainingSeconds : current.totalSeconds);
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
        const nextTotal = Math.max(nextRemaining, current.totalSeconds + (current.isRunning ? 0 : deltaSeconds));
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

      resetDemoData: () => {
        const fresh = createInitialState();
        set({
          plan: fresh.plan,
          history: fresh.history,
          progressions: fresh.progressions,
          activeWorkout: fresh.activeWorkout,
          variationSeed: 0,
          toastMessage: 'Reset to fresh sample training profile.',
        });
      },
    }),
    {
      name: 'workout-wise-store-v1',
      partialize: (state) => ({
        plan: state.plan,
        history: state.history,
        progressions: state.progressions,
        activeWorkout: state.activeWorkout,
        variationSeed: state.variationSeed,
      }),
    },
  ),
);
