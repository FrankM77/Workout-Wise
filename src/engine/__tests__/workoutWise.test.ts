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

