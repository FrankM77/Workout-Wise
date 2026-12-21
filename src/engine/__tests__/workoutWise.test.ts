import { describe, expect, it, beforeEach } from 'vitest';
import { EXERCISE_MAP } from '@/data/exercises';
import { createSampleHistory, DEFAULT_PLAN_SETTINGS } from '@/data/sampleData';
import { evaluateExerciseProgression } from '@/engine/progressionRules';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import {
  computeProgressionFromEffort,
  generateAdaptiveWorkout,
} from '@/engine/workoutGenerator';
import type { PlanSettings } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { getLocalDateISO, parseLocalDateISO } from '@/utils/dateUtils';
import { calculatePlates } from '@/utils/plateCalc';

describe('Adaptive Workout Generator', () => {
  it('generates exclusively bodyweight & calisthenics exercises under no_equipment', () => {
    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      activeLocation: 'no_equipment',
    };
    const recovery = computeRecoverySummary([], plan.workoutFormat);
    const workout = generateAdaptiveWorkout({ plan, recovery, progressions: {} });

    expect(workout.locationId).toBe('no_equipment');
    expect(workout.exercises.length).toBeGreaterThanOrEqual(4);

    for (const ex of workout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      expect(def).toBeDefined();
      expect(
        def.requiredEquipment.length === 0 ||
          (def.requiredEquipment.length === 1 && def.requiredEquipment[0] === 'bodyweight'),
      ).toBe(true);
      expect(ex.targetWeightLb).toBe(0);
    }
  });

  it('strictly respects custom per-location equipment inventory (e.g. Hotel without barbell)', () => {
    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      activeLocation: 'hotel',
      locationEquipment: {
        ...DEFAULT_PLAN_SETTINGS.locationEquipment,
        hotel: ['dumbbells', 'bench'],
      },
    };
    const recovery = computeRecoverySummary([], plan.workoutFormat);
    const workout = generateAdaptiveWorkout({ plan, recovery, progressions: {} });

    for (const ex of workout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      const allowed = def.requiredEquipment.every(
        (eq) => eq === 'bodyweight' || ['dumbbells', 'bench'].includes(eq),
      );
      expect(allowed).toBe(true);
    }
  });

  it('excludes exercises contraindicated by user injuries/limitations', () => {
    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      limitations: ['lower_back', 'shoulders'],
    };
    const recovery = computeRecoverySummary([], plan.workoutFormat);
    const workout = generateAdaptiveWorkout({
      plan,
      recovery,
      progressions: {},
      overrideFocus: 'Full Body',
    });

    for (const ex of workout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      expect(def.contraindications).not.toContain('lower_back');
      expect(def.contraindications).not.toContain('shoulders');
    }
  });
});

describe('Effort-Based Progression Adaptation', () => {
  const deadlift = EXERCISE_MAP['barbell_deadlift'];

  it('increases target weight when effort is easy (0-4)', () => {
    const prog = computeProgressionFromEffort(
      deadlift,
      [{ setNumber: 1, targetReps: 6, targetWeightLb: 225, actualReps: 6, actualWeightLb: 225, completed: true }],
      3,
    );
    expect(prog.recommendedWeightLb).toBe(235);
  });

  it('trims weight slightly to protect recovery on max effort (10)', () => {
    const prog = computeProgressionFromEffort(
      deadlift,
      [{ setNumber: 1, targetReps: 6, targetWeightLb: 225, actualReps: 6, actualWeightLb: 225, completed: true }],
      10,
    );
    expect(prog.recommendedWeightLb).toBeLessThan(225);
  });

  it('holds weight when logged reps fall 2+ below target even at moderate effort', () => {
    const evaluation = evaluateExerciseProgression(
      deadlift,
      [{ setNumber: 1, targetReps: 8, targetWeightLb: 225, actualReps: 5, actualWeightLb: 225, completed: true }],
      6,
    );
    expect(evaluation.direction).toBe('hold');
    expect(evaluation.progression.recommendedWeightLb).toBe(225);
  });

  it('caps progression when primary muscles are fatigued below 70% readiness', () => {
    const row = EXERCISE_MAP['barbell_bent_row'];
    const now = new Date(2026, 11, 21, 10, 0, 0);
    const fatiguedRecovery = computeRecoverySummary(createSampleHistory(now), 'full_body', now);
    const evaluation = evaluateExerciseProgression(
      row,
      [{ setNumber: 1, targetReps: 8, targetWeightLb: 155, actualReps: 8, actualWeightLb: 155, completed: true }],
      6,
      fatiguedRecovery,
    );
    expect(evaluation.direction).toBe('hold');
    expect(evaluation.progression.recommendedWeightLb).toBe(155);
  });
});

describe('Muscle Readiness & Recovery Engine', () => {
  it('flags recently trained Upper Pull muscles as needing more recovery than rested muscles', () => {
    const now = new Date(2026, 11, 21, 10, 0, 0);
    const history = createSampleHistory(now);
    const summary = computeRecoverySummary(history, 'full_body', now);

    expect(summary.muscles.upper_back.readinessPct).toBeLessThan(summary.muscles.chest.readinessPct);
    expect(summary.muscles.rear_delts.readinessPct).toBeLessThan(70);
    expect(summary.muscles.chest.readinessPct).toBeGreaterThanOrEqual(80);
    expect(summary.recommendedFocus).not.toBe('Upper Pull');
  });
});

describe('Plate Calculator & Date Utils', () => {
  it('calculates standard barbell plates accurately', () => {
    const res135 = calculatePlates(135, 45);
    expect(res135.perSideWeight).toBe(45);
    expect(res135.plateCounts).toHaveLength(1);
    expect(res135.plateCounts[0].plate.weight).toBe(45);

    const res205 = calculatePlates(205, 45);
    expect(res205.perSideWeight).toBe(80);
    expect(res205.achievableWeight).toBe(205);

    const barOnly = calculatePlates(45, 45);
    expect(barOnly.perSidePlates).toHaveLength(0);
  });

  it('parses local YYYY-MM-DD dates at local noon without UTC off-by-one shift', () => {
    const parsed = parseLocalDateISO('2026-12-20');
    expect(getLocalDateISO(parsed)).toBe('2026-12-20');
    expect(parsed.getHours()).toBe(12);
  });
});

describe('Workout Wise Store Integration Flow', () => {
  beforeEach(() => {
    useWorkoutStore.getState().resetDemoData();
  });

  it('logs all sets, saves effort 0-10 progression, and completes a workout into History', () => {
    const store = useWorkoutStore.getState();
    const initialHistoryCount = store.history.length;
    const firstExercise = store.activeWorkout.exercises[0];

    let finishedExercise = false;
    for (const s of firstExercise.sets) {
      const res = useWorkoutStore
        .getState()
        .logSet(firstExercise.instanceId, s.setNumber, s.targetReps, s.targetWeightLb);
      finishedExercise = res.allSetsCompleted;
    }
    expect(finishedExercise).toBe(true);

    useWorkoutStore.getState().submitExerciseEffort(firstExercise.instanceId, 8);
    const updatedEx = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.instanceId === firstExercise.instanceId);
    expect(updatedEx?.effortRating).toBe(8);
    expect(useWorkoutStore.getState().progressions[firstExercise.exerciseId]?.lastEffort).toBe(8);

    const completed = useWorkoutStore.getState().completeWorkout();
    expect(completed).not.toBeNull();
    expect(useWorkoutStore.getState().history.length).toBe(initialHistoryCount + 1);
  });

  it('switches to No equipment and regenerates pure bodyweight exercises', () => {
    useWorkoutStore.getState().setActiveLocation('no_equipment');
    const workout = useWorkoutStore.getState().activeWorkout;
    expect(workout.locationId).toBe('no_equipment');
    for (const ex of workout.exercises) {
      expect(ex.targetWeightLb).toBe(0);
    }
  });

  it('adds, removes, and resets custom equipment independently per location', () => {
    useWorkoutStore.getState().addCustomEquipment('home', 'Gymnastic Rings');
    expect(useWorkoutStore.getState().plan.customEquipmentByLocation.home).toContain(
      'Gymnastic Rings',
    );
    expect(useWorkoutStore.getState().plan.customEquipmentByLocation.hotel).not.toContain(
      'Gymnastic Rings',
    );

    useWorkoutStore.getState().removeCustomEquipment('home', 'Gymnastic Rings');
    expect(useWorkoutStore.getState().plan.customEquipmentByLocation.home).not.toContain(
      'Gymnastic Rings',
    );

    useWorkoutStore.getState().toggleLocationEquipment('hotel', 'dumbbells');
    expect(useWorkoutStore.getState().plan.locationEquipment.hotel).not.toContain('dumbbells');
    useWorkoutStore.getState().resetLocationEquipment('hotel');
    expect(useWorkoutStore.getState().plan.locationEquipment.hotel).toContain('dumbbells');
  });
});

describe('Completion-Based Recovery Flow', () => {
  beforeEach(() => {
    useWorkoutStore.getState().resetDemoData();
    // Seed a controlled active workout with two distinct exercises (Triceps + Quads)
    useWorkoutStore.setState((state) => ({
      history: [],
      activeWorkout: {
        ...state.activeWorkout,
        id: 'controlled-workout-1',
        title: 'Full Body',
        exercises: [
          {
            instanceId: 'ex-triceps',
            exerciseId: 'cable_triceps_pushdown',
            name: 'Cable Triceps Pushdown',
            visual: 'triceps',
            trackingType: 'weight_reps',
            plannedSets: 4,
            targetReps: 12,
            targetWeightLb: 70,
            restSec: 75,
            effortRating: null,
            sets: [
              { setNumber: 1, targetReps: 12, targetWeightLb: 70, actualReps: 12, actualWeightLb: 70, completed: false },
              { setNumber: 2, targetReps: 12, targetWeightLb: 70, actualReps: 12, actualWeightLb: 70, completed: false },
              { setNumber: 3, targetReps: 12, targetWeightLb: 70, actualReps: 12, actualWeightLb: 70, completed: false },
              { setNumber: 4, targetReps: 12, targetWeightLb: 70, actualReps: 12, actualWeightLb: 70, completed: false },
            ],
          },
          {
            instanceId: 'ex-quads',
            exerciseId: 'barbell_back_squat',
            name: 'Barbell Back Squat',
            visual: 'squat',
            trackingType: 'weight_reps',
            plannedSets: 4,
            targetReps: 8,
            targetWeightLb: 225,
            restSec: 150,
            effortRating: null,
            sets: [
              { setNumber: 1, targetReps: 8, targetWeightLb: 225, actualReps: 8, actualWeightLb: 225, completed: false },
              { setNumber: 2, targetReps: 8, targetWeightLb: 225, actualReps: 8, actualWeightLb: 225, completed: false },
              { setNumber: 3, targetReps: 8, targetWeightLb: 225, actualReps: 8, actualWeightLb: 225, completed: false },
              { setNumber: 4, targetReps: 8, targetWeightLb: 225, actualReps: 8, actualWeightLb: 225, completed: false },
            ],
          },
        ],
      },
    }));
  });

  it('1. logging sets and effort ratings does not update recovery while workout is in progress', () => {
    const before = computeRecoverySummary(useWorkoutStore.getState().history);
    expect(before.muscles.triceps.readinessPct).toBe(100);

    // Log 3 sets + max effort rating while workout remains active
    useWorkoutStore.getState().logSet('ex-triceps', 1, 12, 75);
    useWorkoutStore.getState().logSet('ex-triceps', 2, 11, 75);
    useWorkoutStore.getState().logSet('ex-triceps', 3, 10, 75);
    useWorkoutStore.getState().submitExerciseEffort('ex-triceps', 10);

    // Verify logged set data and effort are saved on activeWorkout
    const activeTriceps = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.instanceId === 'ex-triceps');
    expect(activeTriceps?.sets.filter((s) => s.completed)).toHaveLength(3);
    expect(activeTriceps?.sets[1].actualReps).toBe(11);
    expect(activeTriceps?.sets[1].actualWeightLb).toBe(75);
    expect(activeTriceps?.effortRating).toBe(10);

    // Recovery must remain completely unchanged prior to completing the workout
    const during = computeRecoverySummary(useWorkoutStore.getState().history);
    expect(during.muscles.triceps.readinessPct).toBe(100);
    expect(during.muscles.quads.readinessPct).toBe(100);
  });

  it('2. completing a workout updates recovery once using only completed sets and recorded values', () => {
    // Complete only 3 of 4 planned sets of triceps at effort 10 (leaving set 4 uncompleted)
    useWorkoutStore.getState().logSet('ex-triceps', 1, 12, 75);
    useWorkoutStore.getState().logSet('ex-triceps', 2, 12, 75);
    useWorkoutStore.getState().logSet('ex-triceps', 3, 10, 75);
    useWorkoutStore.getState().submitExerciseEffort('ex-triceps', 10);

    const completed = useWorkoutStore.getState().completeWorkout('controlled-workout-1');
    expect(completed).not.toBeNull();
    expect(completed?.exercises).toHaveLength(1);
    expect(completed?.exercises[0].setsCompleted).toBe(3); // 4th planned set not counted
    expect(completed?.exercises[0].totalReps).toBe(34);
    expect(completed?.exercises[0].topWeightLb).toBe(75);
    expect(completed?.exercises[0].volumeLb).toBe(34 * 75);
    expect(completed?.exercises[0].effortRating).toBe(10);

    const after = computeRecoverySummary(useWorkoutStore.getState().history);
    expect(after.muscles.triceps.readinessPct).toBeLessThan(45);
    expect(['recovering', 'needs_recovery']).toContain(after.muscles.triceps.tier);
  });

  it('3. skipped exercises and uncompleted sets are excluded from completed work and recovery', () => {
    // Log only 2 sets of triceps, skip Barbell Back Squat entirely
    useWorkoutStore.getState().logSet('ex-triceps', 1, 12, 70);
    useWorkoutStore.getState().logSet('ex-triceps', 2, 12, 70);

    const completed = useWorkoutStore.getState().completeWorkout('controlled-workout-1');
    expect(completed?.exerciseCount).toBe(1);
    expect(completed?.exercises.some((e) => e.exerciseId === 'barbell_back_squat')).toBe(false);

    const after = computeRecoverySummary(useWorkoutStore.getState().history);
    expect(after.muscles.triceps.readinessPct).toBeLessThan(100);
    expect(after.muscles.quads.readinessPct).toBe(100);
    expect(after.muscles.glutes.readinessPct).toBe(100);
  });

  it('4. duplicate completion of the same workout does not double-count training load', () => {
    useWorkoutStore.getState().logSet('ex-triceps', 1, 12, 70);
    useWorkoutStore.getState().logSet('ex-triceps', 2, 12, 70);
    useWorkoutStore.getState().submitExerciseEffort('ex-triceps', 8);

    const first = useWorkoutStore.getState().completeWorkout('controlled-workout-1');
    expect(first).not.toBeNull();
    const historyAfterFirst = useWorkoutStore.getState().history;
    const recoveryAfterFirst = computeRecoverySummary(historyAfterFirst);

    // Attempt 1: call completeWorkout again with the same workout ID
    const second = useWorkoutStore.getState().completeWorkout('controlled-workout-1');
    expect(second).toBeNull();

    // Attempt 2: call completeWorkout with no arguments immediately after (new workout has 0 sets)
    const third = useWorkoutStore.getState().completeWorkout();
    expect(third).toBeNull();

    // Attempt 3: even if stale activeWorkout state were somehow restored with the same ID
    useWorkoutStore.setState((state) => ({
      activeWorkout: {
        ...state.activeWorkout,
        id: 'controlled-workout-1',
        exercises: [
          {
            instanceId: 'ex-triceps',
            exerciseId: 'cable_triceps_pushdown',
            name: 'Cable Triceps Pushdown',
            visual: 'triceps',
            trackingType: 'weight_reps',
            plannedSets: 2,
            targetReps: 12,
            targetWeightLb: 70,
            restSec: 75,
            effortRating: 8,
            sets: [
              { setNumber: 1, targetReps: 12, targetWeightLb: 70, actualReps: 12, actualWeightLb: 70, completed: true },
              { setNumber: 2, targetReps: 12, targetWeightLb: 70, actualReps: 12, actualWeightLb: 70, completed: true },
            ],
          },
        ],
      },
    }));
    const fourth = useWorkoutStore.getState().completeWorkout('controlled-workout-1');
    expect(fourth).toBeNull();

    // History length and recovery readiness remain identical to the single completion
    expect(useWorkoutStore.getState().history).toHaveLength(1);
    const recoveryAfterRetries = computeRecoverySummary(useWorkoutStore.getState().history);
    expect(recoveryAfterRetries.muscles.triceps.readinessPct).toBe(
      recoveryAfterFirst.muscles.triceps.readinessPct,
    );
  });
});

