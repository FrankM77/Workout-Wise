import { describe, expect, it, beforeEach } from 'vitest';
import {
  formatResistanceConfig,
  makeAssignmentId,
  resolveEffectiveEquipmentForLocation,
  STANDARD_EQUIPMENT_CATALOG,
} from '@/data/equipmentCatalog';
import { EXERCISE_MAP, EXERCISES } from '@/data/exercises';
import {
  buildYouTubeNoCookieEmbedUrl,
  getCuratedVideoRef,
} from '@/data/exerciseVideos';
import { createSampleHistory, DEFAULT_PLAN_SETTINGS } from '@/data/sampleData';
import { evaluateExerciseProgression } from '@/engine/progressionRules';
import { computeRecoverySummary, RECOVERY_LOOKBACK_HOURS } from '@/engine/recoveryEngine';
import {
  computeProgressionFromEffort,
  generateAdaptiveWorkout,
} from '@/engine/workoutGenerator';
import {
  buildDerivedRecoverySnapshot,
  customEquipmentToFirestore,
  shouldAcceptRemoteUpdate,
  stripUndefined,
} from '@/mappers/firestoreMappers';
import type {
  CustomEquipmentItem,
  LocationInventoryAssignment,
  PlanSettings,
} from '@/models/types';
import {
  getRecoveryWindowCutoffISO,
  validateEquipmentPhotoFile,
} from '@/services/workoutSyncService';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { getLocalDateISO, parseLocalDateISO } from '@/utils/dateUtils';
import { calculatePlates } from '@/utils/plateCalc';
import { getSyncStatusDisplay } from '@/utils/syncStatusDisplay';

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

  it('5. persists individual completedSet records and collision-resistant workout IDs', () => {
    useWorkoutStore.getState().logSet('ex-triceps', 1, 12, 70);
    useWorkoutStore.getState().logSet('ex-triceps', 2, 11, 75);
    useWorkoutStore.getState().submitExerciseEffort('ex-triceps', 9);

    const completed = useWorkoutStore.getState().completeWorkout('controlled-workout-1');
    expect(completed?.exercises[0].completedSets).toHaveLength(2);
    expect(completed?.exercises[0].completedSets?.[0].actualWeightLb).toBe(70);
    expect(completed?.exercises[0].completedSets?.[1].actualReps).toBe(11);
    expect(completed?.exercises[0].completedSets?.[1].actualWeightLb).toBe(75);

    const nextA = useWorkoutStore.getState().activeWorkout.id;
    useWorkoutStore.getState().regenerateWorkout();
    const nextB = useWorkoutStore.getState().activeWorkout.id;
    expect(nextA).not.toBe(nextB);
    expect(nextA.startsWith('wk-')).toBe(true);
  });
});

describe('Phase 1 & 2 — Sync Mappers, Reconciliation & Account Isolation', () => {
  it('strips nested undefined fields safely for Firestore', () => {
    const cleaned = stripUndefined({
      id: 'wk-1',
      optionalNote: undefined,
      nested: { a: 1, b: undefined },
      list: [{ x: 1, y: undefined }],
    });
    expect('optionalNote' in cleaned).toBe(false);
    expect('b' in cleaned.nested).toBe(false);
    expect('y' in cleaned.list[0]).toBe(false);
  });

  it('does not blindly overwrite newer local or unsynced data with an older remote snapshot', () => {
    expect(
      shouldAcceptRemoteUpdate({
        localUpdatedAt: '2026-12-26T15:00:00.000Z',
        remoteUpdatedAt: '2026-12-26T14:55:00.000Z',
        hasPendingLocalWrites: false,
      }),
    ).toBe(false);

    expect(
      shouldAcceptRemoteUpdate({
        localUpdatedAt: '2026-12-26T14:00:00.000Z',
        remoteUpdatedAt: '2026-12-26T15:00:00.000Z',
        hasPendingLocalWrites: true,
      }),
    ).toBe(false);

    expect(
      shouldAcceptRemoteUpdate({
        localUpdatedAt: '2026-12-26T14:00:00.000Z',
        remoteUpdatedAt: '2026-12-26T15:00:00.000Z',
        hasPendingLocalWrites: false,
      }),
    ).toBe(true);
  });

  it('starts cloud accounts clean (never syncing demo history) and isolates sign-out state', () => {
    useWorkoutStore.getState().resetDemoData();
    expect(useWorkoutStore.getState().history.length).toBeGreaterThan(0); // demo workouts in guest mode

    // User customizes goal before signing in
    useWorkoutStore.getState().updatePlan({ goal: 'build_strength' });

    useWorkoutStore.getState().connectCloudAccount('uid-alice');
    expect(useWorkoutStore.getState().activeUid).toBe('uid-alice');
    expect(useWorkoutStore.getState().history).toHaveLength(0); // demo workouts excluded
    expect(Object.keys(useWorkoutStore.getState().progressions)).toHaveLength(0);
    expect(useWorkoutStore.getState().plan.goal).toBe('build_strength'); // user plan preserved

    // Derived recovery snapshot is explicitly marked derived & rebuildable
    const summary = computeRecoverySummary([], 'full_body');
    const snap = buildDerivedRecoverySnapshot(summary, null);
    expect(snap.derived).toBe(true);
    expect(snap.rebuildableFromHistory).toBe(true);

    // Sign out clears account context cleanly
    useWorkoutStore.getState().disconnectCloudAccount();
    expect(useWorkoutStore.getState().activeUid).toBeNull();
  });

  it('derives the Firestore recovery query cutoff directly from RECOVERY_LOOKBACK_HOURS', () => {
    const now = new Date('2026-12-26T18:00:00.000Z');
    const cutoffISO = getRecoveryWindowCutoffISO(now);
    const diffHours = (now.getTime() - new Date(cutoffISO).getTime()) / (60 * 60 * 1000);

    // Matches RECOVERY_LOOKBACK_HOURS plus a 1-hour clock-skew cushion
    expect(RECOVERY_LOOKBACK_HOURS).toBe(120);
    expect(diffHours).toBe(RECOVERY_LOOKBACK_HOURS + 1);
  });
});

describe('Phase 3 — Equipment Catalog, Explicit Location Inventory & Custom Equipment', () => {
  beforeEach(() => {
    useWorkoutStore.getState().resetDemoData();
  });

  it('keeps per-location equipment configs independent and never auto-moves equipment', () => {
    const store = useWorkoutStore.getState();
    const gymDbId = makeAssignmentId('gym', 'standard', 'dumbbells');
    const homeDbId = makeAssignmentId('home', 'standard', 'dumbbells');

    store.updateAssignmentConfig(gymDbId, '5–120 lb commercial rack');
    store.updateAssignmentConfig(homeDbId, 'Adjustable 5–50 lb');

    const inv = useWorkoutStore.getState().locationInventory;
    expect(inv.find((a) => a.id === gymDbId)?.configNote).toBe('5–120 lb commercial rack');
    expect(inv.find((a) => a.id === homeDbId)?.configNote).toBe('Adjustable 5–50 lb');

    // Assigning a custom item to Home and Gym creates two independent location assignments
    const rings: CustomEquipmentItem = {
      id: 'eq-rings-1',
      title: 'Wood Gymnastic Rings',
      description: 'Suspended rings',
      category: 'rope_suspension',
      capabilityTag: 'pullup_bar',
      specs: '18 ft straps',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    useWorkoutStore.getState().upsertCustomEquipment(rings, [
      { locationId: 'home', configNote: 'Garage ceiling mount' },
      { locationId: 'gym', configNote: 'Rig rack bay 2' },
    ]);

    const afterInv = useWorkoutStore.getState().locationInventory;
    expect(
      afterInv.find((a) => a.id === makeAssignmentId('home', 'custom', 'eq-rings-1'))?.configNote,
    ).toBe('Garage ceiling mount');
    expect(
      afterInv.find((a) => a.id === makeAssignmentId('gym', 'custom', 'eq-rings-1'))?.configNote,
    ).toBe('Rig rack bay 2');

    // Unassigning from Home leaves Gym untouched
    useWorkoutStore.getState().unassignEquipmentFromLocation('home', 'custom', 'eq-rings-1');
    const finalInv = useWorkoutStore.getState().locationInventory;
    expect(finalInv.some((a) => a.id === makeAssignmentId('home', 'custom', 'eq-rings-1'))).toBe(
      false,
    );
    expect(finalInv.some((a) => a.id === makeAssignmentId('gym', 'custom', 'eq-rings-1'))).toBe(
      true,
    );
  });

  it('never lets an unmapped custom Other item silently qualify for barbell exercises', () => {
    const fakeBarbell: CustomEquipmentItem = {
      id: 'eq-other-1',
      title: 'Barbell', // misleading display name — MUST NOT match by name!
      description: 'Custom unmapped item',
      category: 'other',
      capabilityTag: 'unmapped',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const assignments: LocationInventoryAssignment[] = [
      {
        id: makeAssignmentId('home', 'custom', 'eq-other-1'),
        locationId: 'home',
        equipmentType: 'custom',
        equipmentId: 'eq-other-1',
        assignedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    const effective = resolveEffectiveEquipmentForLocation('home', assignments, [fakeBarbell]);
    expect(effective).not.toContain('barbell');
    expect(effective).toHaveLength(0);
  });

  it('validates custom equipment photo file type and 5 MB size cap', () => {
    const validFile = new File([new Uint8Array(1024)], 'bar.jpg', { type: 'image/jpeg' });
    const badType = new File([new Uint8Array(1024)], 'manual.pdf', { type: 'application/pdf' });
    const tooLarge = new File([new Uint8Array(6 * 1024 * 1024)], 'huge.png', {
      type: 'image/png',
    });

    expect(validateEquipmentPhotoFile(validFile)).toBeNull();
    expect(validateEquipmentPhotoFile(badType)).toContain('JPEG');
    expect(validateEquipmentPhotoFile(tooLarge)).toContain('5 MB');
  });

  it('keeps offline custom equipment photos locally, strips data URLs from Firestore, and uploads on reconnect', async () => {
    const sampleDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/';
    const nowISO = new Date().toISOString();
    const offlineItem: CustomEquipmentItem = {
      id: 'eq-offline-1',
      title: 'Safety Squat Bar',
      description: 'Cambered padded squat bar',
      category: 'bars_plates',
      capabilityTag: 'barbell',
      specs: '65 lb bar weight',
      pendingPhotoDataUrl: sampleDataUrl,
      createdAt: nowISO,
      updatedAt: nowISO,
    };

    // Firestore mapper MUST never write local pendingPhotoDataUrl or raw data: URLs to Firestore
    const firestorePayload = customEquipmentToFirestore(
      { ...offlineItem, photoUrl: sampleDataUrl },
      'uid-alice',
    );
    expect(firestorePayload.pendingPhotoDataUrl).toBeUndefined();
    expect(firestorePayload.photoUrl).toBeUndefined();
    expect(firestorePayload.title).toBe('Safety Squat Bar');

    // Save locally while offline/signed out, then connect account
    useWorkoutStore.getState().upsertCustomEquipment(offlineItem, [{ locationId: 'home' }]);
    expect(
      useWorkoutStore.getState().customEquipment.find((c) => c.id === 'eq-offline-1')
        ?.pendingPhotoDataUrl,
    ).toBe(sampleDataUrl);

    useWorkoutStore.getState().connectCloudAccount('uid-alice');

    // A failed upload must preserve pendingPhotoDataUrl for retry
    const failedResult = await useWorkoutStore
      .getState()
      .flushPendingCustomEquipmentPhotos(async () => {
        throw new Error('Network offline');
      });
    expect(failedResult).toEqual({ uploadedCount: 0, failedCount: 1 });
    expect(
      useWorkoutStore.getState().customEquipment.find((c) => c.id === 'eq-offline-1')
        ?.pendingPhotoDataUrl,
    ).toBe(sampleDataUrl);

    // When online, flush uploads the queued photo and replaces pendingPhotoDataUrl with Storage URL
    let uploadedFilename = '';
    const successResult = await useWorkoutStore
      .getState()
      .flushPendingCustomEquipmentPhotos(async (uid, eqId, file) => {
        uploadedFilename = file.name;
        return {
          photoPath: `users/${uid}/equipment/${eqId}/${file.name}`,
          photoUrl: `https://storage.example.test/${uid}/${eqId}.jpg`,
        };
      });
    expect(successResult).toEqual({ uploadedCount: 1, failedCount: 0 });
    expect(uploadedFilename).toBe('eq-offline-1.jpg');

    const updated = useWorkoutStore
      .getState()
      .customEquipment.find((c) => c.id === 'eq-offline-1');
    expect(updated?.pendingPhotoDataUrl).toBeUndefined();
    expect(updated?.photoPath).toBe('users/uid-alice/equipment/eq-offline-1/eq-offline-1.jpg');
    expect(updated?.photoUrl).toBe('https://storage.example.test/uid-alice/eq-offline-1.jpg');

    useWorkoutStore.getState().disconnectCloudAccount();
  });

  it('includes the complete 9-category standard equipment catalog with unique IDs', () => {
    const ids = new Set(STANDARD_EQUIPMENT_CATALOG.map((item) => item.id));
    expect(ids.size).toBe(STANDARD_EQUIPMENT_CATALOG.length);
    expect(STANDARD_EQUIPMENT_CATALOG.length).toBe(74);

    const labels = STANDARD_EQUIPMENT_CATALOG.map((i) => i.label);
    for (const required of [
      'Dumbbells',
      'Kettlebells',
      'Medicine Ball',
      'Barbells',
      'Plates',
      'Trap Bar',
      'Yoke',
      'Glute Ham Raise Bench',
      'Crossover Cable',
      'Mini Loop Bands',
      'BOSU® Balance Trainer',
      'Hammer Strength (Leverage) Machine (all forms)',
      'Pendulum Squat Machine',
      'Freemotion Machine (all forms)',
      'TRX',
      'Battle Ropes',
      'Rings',
      'Rope',
    ]) {
      expect(labels).toContain(required);
    }
  });

  it('supports independent location-specific variable resistance and caps generated dumbbell weights', () => {
    const store = useWorkoutStore.getState();
    const homeDbId = makeAssignmentId('home', 'standard', 'dumbbells');
    const gymDbId = makeAssignmentId('gym', 'standard', 'dumbbells');

    // Cap Home dumbbells at 35 lb while keeping Gym at 120 lb
    store.updateAssignmentConfig(homeDbId, '', {
      kind: 'weights_lb',
      weightsLb: [5, 10, 15, 20, 25, 30, 35],
      minWeightLb: 5,
      maxWeightLb: 35,
    });

    const homeAssignment = useWorkoutStore
      .getState()
      .locationInventory.find((a) => a.id === homeDbId);
    const gymAssignment = useWorkoutStore
      .getState()
      .locationInventory.find((a) => a.id === gymDbId);

    expect(homeAssignment?.resistanceConfig?.maxWeightLb).toBe(35);
    expect(homeAssignment?.configNote).toBe('5–35 lb');
    expect(gymAssignment?.resistanceConfig?.maxWeightLb).toBe(120);

    // Band resistance formatting works cleanly
    expect(
      formatResistanceConfig({ kind: 'band_levels', bandLevels: ['light', 'heavy'] }),
    ).toBe('Light, Heavy');

    // Switching to Home with advanced experience caps dumbbell exercises at 35 lb
    useWorkoutStore.getState().setActiveLocation('home');
    const homeWorkout = useWorkoutStore.getState().activeWorkout;
    for (const ex of homeWorkout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      if (def?.requiredEquipment.includes('dumbbells') && ex.targetWeightLb > 0) {
        expect(ex.targetWeightLb).toBeLessThanOrEqual(35);
      }
    }
  });
});

describe('Phase 4 — Curated How-To Video & Offline Fallback Guarantees', () => {
  it('uses youtube-nocookie embeds with autoplay=0 and preserves written instructions offline', () => {
    const deadliftVideo = getCuratedVideoRef('barbell_deadlift');
    expect(deadliftVideo).toBeDefined();
    expect(deadliftVideo?.externalUrl).toContain('youtube.com/watch');

    const embedUrl = buildYouTubeNoCookieEmbedUrl(deadliftVideo!.videoId);
    expect(embedUrl).toContain('youtube-nocookie.com/embed/');
    expect(embedUrl).toContain('autoplay=0');

    // Every exercise always has offline-safe written instructions, target muscles, and form phases
    for (const ex of EXERCISES) {
      expect(ex.instructions.length).toBeGreaterThanOrEqual(3);
      expect(ex.primaryMuscles.length).toBeGreaterThanOrEqual(1);
      expect(ex.formPhases.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('Sync Status Display Wording (PlanView & SyncStatusBadge)', () => {
  const sampleUser = {
    uid: 'uid-frank',
    displayName: 'Frank M',
    email: 'frank@example.com',
    photoURL: null,
  };

  it('distinguishes signed-out online ("Local Only") from signed-out offline ("Offline · Local Only")', () => {
    const signedOutOnline = getSyncStatusDisplay({
      user: null,
      isOnline: true,
      syncStatus: 'local_only',
      pendingWriteCount: 0,
      firebaseAvailable: false,
    });
    expect(signedOutOnline.title).toBe('Local Only');
    expect(signedOutOnline.subtitle).toBe('Saved on this device.');
    expect(signedOutOnline.badgeLabel).toBe('Local');
    expect(signedOutOnline.title.toLowerCase()).not.toContain('offline');

    const signedOutOffline = getSyncStatusDisplay({
      user: null,
      isOnline: false,
      syncStatus: 'local_only',
      pendingWriteCount: 0,
      firebaseAvailable: true,
    });
    expect(signedOutOffline.title).toBe('Offline · Local Only');
    expect(signedOutOffline.subtitle).toContain('saved on this device');
    expect(signedOutOffline.badgeLabel).toBe('Offline');
  });

  it('shows synced only when signed in, online, synced, and with zero pending writes', () => {
    const synced = getSyncStatusDisplay({
      user: sampleUser,
      isOnline: true,
      syncStatus: 'synced',
      pendingWriteCount: 0,
    });
    expect(synced.title).toBe('Frank M');
    expect(synced.subtitle).toBe('Cloud sync: synced');
    expect(synced.badgeLabel).toBe('Synced');
    expect(synced.tone).toBe('synced');

    // Falls back to email when displayName is absent
    const emailOnly = getSyncStatusDisplay({
      user: { ...sampleUser, displayName: null },
      isOnline: true,
      syncStatus: 'synced',
      pendingWriteCount: 0,
    });
    expect(emailOnly.title).toBe('frank@example.com');

    // Does not falsely report synced while writes are still pending even if online
    const pendingWhileOnline = getSyncStatusDisplay({
      user: sampleUser,
      isOnline: true,
      syncStatus: 'synced',
      pendingWriteCount: 2,
    });
    expect(pendingWhileOnline.subtitle).toBe('Syncing (2 pending)');
    expect(pendingWhileOnline.badgeLabel).toBe('Syncing');
    expect(pendingWhileOnline.tone).toBe('syncing');
  });

  it('shows queued offline state and calm non-alarming error/paused states while keeping local use clear', () => {
    const offlineQueued = getSyncStatusDisplay({
      user: sampleUser,
      isOnline: false,
      syncStatus: 'offline_pending',
      pendingWriteCount: 3,
    });
    expect(offlineQueued.subtitle).toContain('Offline · changes queued');
    expect(offlineQueued.badgeLabel).toBe('Offline (3)');
    expect(offlineQueued.tone).toBe('warning');

    const syncErr = getSyncStatusDisplay({
      user: sampleUser,
      isOnline: true,
      syncStatus: 'error',
      pendingWriteCount: 0,
    });
    expect(syncErr.badgeLabel).toBe('Sync issue');
    expect(syncErr.subtitle).toContain('saved on this device');
    expect(syncErr.tone).toBe('error');

    const authPaused = getSyncStatusDisplay({
      user: sampleUser,
      isOnline: true,
      syncStatus: 'auth_paused',
      pendingWriteCount: 0,
    });
    expect(authPaused.badgeLabel).toBe('Sync paused');
    expect(authPaused.subtitle).toContain('local training remains available');
    expect(authPaused.tone).toBe('warning');
  });
});

