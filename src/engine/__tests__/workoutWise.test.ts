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
import {
  computeRecoverySummary,
  MAX_WEEKLY_VOLUME_PENALTY,
  MUSCLE_DECAY_HOURS,
  RECOVERY_LOOKBACK_HOURS,
  WEEKLY_HARD_SET_SOFT_THRESHOLD,
} from '@/engine/recoveryEngine';
import {
  computeProgressionFromEffort,
  generateAdaptiveWorkout,
  scoreExerciseCandidate,
} from '@/engine/workoutGenerator';
import {
  activeWorkoutFromFirestore,
  activeWorkoutToFirestore,
  buildDerivedRecoverySnapshot,
  completedWorkoutFromFirestore,
  completedWorkoutToFirestore,
  customEquipmentToFirestore,
  normalizeTimestampISO,
  planFromFirestore,
  planToFirestore,
  shouldAcceptRemoteUpdate,
  stripUndefined,
} from '@/mappers/firestoreMappers';
import type {
  CompletedWorkout,
  CustomEquipmentItem,
  LocationInventoryAssignment,
  PlanSettings,
} from '@/models/types';
import {
  getRecoveryWindowCutoffISO,
  validateEquipmentPhotoFile,
} from '@/services/workoutSyncService';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import {
  BACKUP_APP_ID,
  BACKUP_SCHEMA_VERSION,
  exportBackupPayload,
  getBackupFilename,
  parseAndValidateBackup,
  serializeBackupJson,
} from '@/utils/backup';
import { getLocalDateISO, parseLocalDateISO } from '@/utils/dateUtils';
import { calculatePlates } from '@/utils/plateCalc';
import {
  acquireScrollLock,
  getActiveScrollLockCount,
  resetScrollLock,
} from '@/utils/scrollLock';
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

    // Matches RECOVERY_LOOKBACK_HOURS (168h / 7-day rolling window) plus a 1-hour clock-skew cushion
    expect(RECOVERY_LOOKBACK_HOURS).toBe(168);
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

describe('Daily Readiness Check-In, Muscle-Specific Decay & Timestamp Hygiene', () => {
  const fixedNow = new Date('2026-12-29T18:00:00.000Z');

  function makeSession(
    id: string,
    hoursAgo: number,
    title: CompletedWorkout['title'],
    exercises: CompletedWorkout['exercises'],
  ): CompletedWorkout {
    const completedAt = new Date(fixedNow.getTime() - hoursAgo * 60 * 60 * 1000).toISOString();
    return {
      id,
      sourceWorkoutId: id,
      title,
      completedAt,
      dateISO: completedAt.slice(0, 10),
      durationMinutes: 45,
      totalVolumeLb: 5000,
      exerciseCount: exercises.length,
      locationId: 'gym',
      averageEffort: 8,
      exercises,
    };
  }

  it('scales readiness by ±10% across dailyReadinessRating 1–5, clamps to [12, 100], and defaults to a no-op', () => {
    const history: CompletedWorkout[] = [
      makeSession('wk-bench', 24, 'Upper Push', [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Flat Bench Press',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 32,
          topWeightLb: 185,
          volumeLb: 5920,
          effortRating: 8,
        },
        {
          // Heavy session right now to test lower-bound clamping at 12
          exerciseId: 'barbell_deadlift',
          name: 'Deadlift',
          trackingType: 'weight_reps',
          setsCompleted: 8,
          totalReps: 40,
          topWeightLb: 315,
          volumeLb: 12600,
          effortRating: 10,
        },
      ]),
      makeSession('wk-deadlift-recent', 1, 'Lower Pull', [
        {
          exerciseId: 'barbell_deadlift',
          name: 'Deadlift',
          trackingType: 'weight_reps',
          setsCompleted: 8,
          totalReps: 40,
          topWeightLb: 315,
          volumeLb: 12600,
          effortRating: 10,
        },
      ]),
    ];

    const omitted = computeRecoverySummary(history, 'full_body', fixedNow);
    const neutral = computeRecoverySummary(history, 'full_body', fixedNow, 3);
    expect(omitted.muscles.chest.readinessPct).toBe(neutral.muscles.chest.readinessPct);
    expect(omitted.overallScore).toBe(neutral.overallScore);

    const r1 = computeRecoverySummary(history, 'full_body', fixedNow, 1);
    const r2 = computeRecoverySummary(history, 'full_body', fixedNow, 2);
    const r4 = computeRecoverySummary(history, 'full_body', fixedNow, 4);
    const r5 = computeRecoverySummary(history, 'full_body', fixedNow, 5);

    // Mid-range muscle scales multiplicatively: readiness * (1 + adj) within ±10%
    const mid = neutral.muscles.chest.readinessPct;
    expect(mid).toBeGreaterThan(22);
    expect(mid).toBeLessThan(90);
    expect(r1.muscles.chest.readinessPct).toBeLessThan(r2.muscles.chest.readinessPct);
    expect(r2.muscles.chest.readinessPct).toBeLessThan(mid);
    expect(mid).toBeLessThan(r4.muscles.chest.readinessPct);
    expect(r4.muscles.chest.readinessPct).toBeLessThan(r5.muscles.chest.readinessPct);
    // Allow ±1 rounding tolerance vs. unrounded baseReadiness * multiplier
    expect(Math.abs(r1.muscles.chest.readinessPct - Math.round(mid * 0.9))).toBeLessThanOrEqual(1);
    expect(Math.abs(r2.muscles.chest.readinessPct - Math.round(mid * 0.95))).toBeLessThanOrEqual(1);
    expect(Math.abs(r4.muscles.chest.readinessPct - Math.round(mid * 1.05))).toBeLessThanOrEqual(1);
    expect(Math.abs(r5.muscles.chest.readinessPct - Math.round(mid * 1.1))).toBeLessThanOrEqual(1);

    // Upper bound clamps at 100 (fresh rested muscles stay 100% on rating 5, drop to 90% on rating 1)
    const freshNeutral = computeRecoverySummary([], 'full_body', fixedNow, 3);
    const freshR5 = computeRecoverySummary([], 'full_body', fixedNow, 5);
    const freshR1 = computeRecoverySummary([], 'full_body', fixedNow, 1);
    expect(freshNeutral.muscles.calves.readinessPct).toBe(100);
    expect(freshR5.muscles.calves.readinessPct).toBe(100);
    expect(freshR1.muscles.calves.readinessPct).toBe(90);

    // Lower bound clamps at 12 and compresses naturally near the floor (12 * 1.1 = 13)
    expect(neutral.muscles.hamstrings.readinessPct).toBe(12);
    expect(r1.muscles.hamstrings.readinessPct).toBe(12);
    expect(r5.muscles.hamstrings.readinessPct).toBe(13);
  });

  it('decays fatigue slower on hamstrings/quads than on biceps/calves and scales by exercise fatigueFactor', () => {
    expect(MUSCLE_DECAY_HOURS.hamstrings).toBeGreaterThanOrEqual(42);
    expect(MUSCLE_DECAY_HOURS.quads).toBeGreaterThanOrEqual(42);
    expect(MUSCLE_DECAY_HOURS.biceps).toBeLessThanOrEqual(30);
    expect(MUSCLE_DECAY_HOURS.calves).toBeLessThanOrEqual(30);

    // Log equal set count & effort 36h ago across single-pattern exercises:
    // db_goblet_squat (quads, fatigueFactor 1.0) vs barbell_curl (biceps, fatigueFactor 1.0)
    // vs standing_calf_raise (calves, fatigueFactor 1.0) vs single_leg_glute_bridge (hamstrings, fatigueFactor 1.0)
    const history: CompletedWorkout[] = [
      makeSession('wk-decay', 36, 'Full Body', [
        {
          exerciseId: 'db_goblet_squat',
          name: 'Dumbbell Goblet Squat',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 32,
          topWeightLb: 60,
          volumeLb: 1920,
          effortRating: 8,
        },
        {
          exerciseId: 'single_leg_glute_bridge',
          name: 'Single-Leg Glute Bridge',
          trackingType: 'bodyweight_reps',
          setsCompleted: 4,
          totalReps: 40,
          topWeightLb: 0,
          volumeLb: 0,
          effortRating: 8,
        },
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 40,
          topWeightLb: 65,
          volumeLb: 2600,
          effortRating: 8,
        },
        {
          exerciseId: 'standing_calf_raise',
          name: 'Standing Calf Raise',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 48,
          topWeightLb: 40,
          volumeLb: 1920,
          effortRating: 8,
        },
      ]),
    ];

    const summary = computeRecoverySummary(history, 'full_body', fixedNow);
    expect(summary.muscles.hamstrings.readinessPct).toBeLessThan(
      summary.muscles.biceps.readinessPct,
    );
    expect(summary.muscles.quads.readinessPct).toBeLessThan(summary.muscles.biceps.readinessPct);
    expect(summary.muscles.hamstrings.readinessPct).toBeLessThan(
      summary.muscles.calves.readinessPct,
    );
    expect(summary.muscles.quads.readinessPct).toBeLessThan(summary.muscles.calves.readinessPct);

    // High fatigueFactor exercise (barbell_rdl, 1.25) produces more hamstring fatigue than neutral (single_leg_glute_bridge, 1.0)
    const rdlSummary = computeRecoverySummary(
      [
        makeSession('wk-rdl', 24, 'Lower Pull', [
          {
            exerciseId: 'barbell_rdl',
            name: 'Barbell Romanian Deadlift',
            trackingType: 'weight_reps',
            setsCompleted: 4,
            totalReps: 32,
            topWeightLb: 185,
            volumeLb: 5920,
            effortRating: 8,
          },
        ]),
      ],
      'full_body',
      fixedNow,
    );
    const bridgeSummary = computeRecoverySummary(
      [
        makeSession('wk-bridge', 24, 'Lower Pull', [
          {
            exerciseId: 'single_leg_glute_bridge',
            name: 'Single-Leg Glute Bridge',
            trackingType: 'bodyweight_reps',
            setsCompleted: 4,
            totalReps: 32,
            topWeightLb: 0,
            volumeLb: 0,
            effortRating: 8,
          },
        ]),
      ],
      'full_body',
      fixedNow,
    );
    expect(rdlSummary.muscles.hamstrings.readinessPct).toBeLessThan(
      bridgeSummary.muscles.hamstrings.readinessPct,
    );
  });

  it('sorts out-of-order history newest-first and safely ignores malformed timestamps', () => {
    const olderLowerPush = makeSession('wk-older', 90, 'Lower Push', [
      {
        exerciseId: 'standing_calf_raise',
        name: 'Standing Calf Raise',
        trackingType: 'weight_reps',
        setsCompleted: 2,
        totalReps: 20,
        topWeightLb: 30,
        volumeLb: 600,
        effortRating: 6,
      },
    ]);
    const newerUpperPush = makeSession('wk-newer', 60, 'Upper Push', [
      {
        exerciseId: 'db_lateral_raise',
        name: 'Dumbbell Lateral Raise',
        trackingType: 'weight_reps',
        setsCompleted: 1,
        totalReps: 10,
        topWeightLb: 15,
        volumeLb: 150,
        effortRating: 5,
      },
    ]);
    const invalidTimestamp: CompletedWorkout = {
      ...olderLowerPush,
      id: 'wk-bad-ts',
      completedAt: 'not-a-valid-timestamp',
      title: 'Lower Pull',
    };

    // Out-of-order [older, newer] and malformed entry must match clean [newer, older]
    const ordered = computeRecoverySummary(
      [newerUpperPush, olderLowerPush],
      'push_pull_legs',
      fixedNow,
    );
    const outOfOrderWithBadTs = computeRecoverySummary(
      [invalidTimestamp, olderLowerPush, newerUpperPush],
      'push_pull_legs',
      fixedNow,
    );

    expect(outOfOrderWithBadTs.overallScore).toBe(ordered.overallScore);
    expect(outOfOrderWithBadTs.recommendedFocus).toBe(ordered.recommendedFocus);
    // Repeat-focus penalty applies to the true newest valid session ('Upper Push'), not 'Lower Push' or invalid entry
    expect(outOfOrderWithBadTs.recommendedFocus).not.toBe('Upper Push');
    for (const muscle of Object.values(outOfOrderWithBadTs.muscles)) {
      expect(Number.isFinite(muscle.readinessPct)).toBe(true);
      expect(muscle.readinessPct).toBe(ordered.muscles[muscle.muscleId].readinessPct);
    }
  });

  it('persists today’s daily readiness check-in in Zustand and immediately reflects it in workout generation', () => {
    useWorkoutStore.getState().resetDemoData();
    const todayISO = getLocalDateISO();

    expect(useWorkoutStore.getState().dailyReadinessByDate[todayISO]).toBeUndefined();

    useWorkoutStore.getState().setDailyReadinessRating(1, todayISO);
    expect(useWorkoutStore.getState().dailyReadinessByDate[todayISO]).toBe(1);

    const lowSummary = computeRecoverySummary(
      useWorkoutStore.getState().history,
      useWorkoutStore.getState().plan.workoutFormat,
      new Date(),
      1,
    );
    const highSummary = computeRecoverySummary(
      useWorkoutStore.getState().history,
      useWorkoutStore.getState().plan.workoutFormat,
      new Date(),
      5,
    );
    expect(lowSummary.overallScore).toBeLessThan(highSummary.overallScore);

    // Explicitly selected focus override must survive toggling the 1–5 daily check-in
    useWorkoutStore.getState().regenerateWorkout('Lower Pull');
    expect(useWorkoutStore.getState().activeWorkout.title).toBe('Lower Pull');
    expect(useWorkoutStore.getState().focusOverride).toBe('Lower Pull');

    useWorkoutStore.getState().setDailyReadinessRating(2, todayISO);
    expect(useWorkoutStore.getState().activeWorkout.title).toBe('Lower Pull');
    expect(useWorkoutStore.getState().focusOverride).toBe('Lower Pull');

    // Pre-workout check-in with `{ startSession: true }` atomically regenerates preserving focusOverride and starts session
    expect(useWorkoutStore.getState().activeWorkout.startedAt).toBeNull();
    useWorkoutStore.getState().setDailyReadinessRating(4, todayISO, { startSession: true });
    expect(useWorkoutStore.getState().dailyReadinessByDate[todayISO]).toBe(4);
    expect(useWorkoutStore.getState().activeWorkout.title).toBe('Lower Pull');
    expect(useWorkoutStore.getState().focusOverride).toBe('Lower Pull');
    expect(useWorkoutStore.getState().activeWorkout.startedAt).not.toBeNull();

    // Mid-session override preserves logged sets and active workout ID without regenerating
    const activeBefore = useWorkoutStore.getState().activeWorkout;
    const firstEx = activeBefore.exercises[0];
    useWorkoutStore.getState().logSet(firstEx.instanceId, 1, firstEx.targetReps, firstEx.targetWeightLb);
    const startedWorkoutId = useWorkoutStore.getState().activeWorkout.id;

    useWorkoutStore.getState().setDailyReadinessRating(5, todayISO);
    expect(useWorkoutStore.getState().dailyReadinessByDate[todayISO]).toBe(5);
    expect(useWorkoutStore.getState().activeWorkout.id).toBe(startedWorkoutId);
    expect(
      useWorkoutStore
        .getState()
        .activeWorkout.exercises.find((e) => e.instanceId === firstEx.instanceId)
        ?.sets[0].completed,
    ).toBe(true);
  });
});

describe('Rolling 7-Day Hard-Set MRV Guard & Systemic Fatigue Bleed', () => {
  const fixedNow = new Date('2026-12-29T18:00:00.000Z');

  function makeSession(
    id: string,
    hoursAgo: number,
    title: CompletedWorkout['title'],
    exercises: CompletedWorkout['exercises'],
  ): CompletedWorkout {
    const completedAt = new Date(fixedNow.getTime() - hoursAgo * 60 * 60 * 1000).toISOString();
    return {
      id,
      sourceWorkoutId: id,
      title,
      completedAt,
      dateISO: completedAt.slice(0, 10),
      durationMinutes: 50,
      totalVolumeLb: 6000,
      exerciseCount: exercises.length,
      locationId: 'gym',
      averageEffort: 8,
      exercises,
    };
  }

  it('ignores sets below RPE 7 and >168h old, and applies bounded MRV penalty above 7-day threshold', () => {
    // 24 sets of barbell_curl at RPE 6 within 168h must count 0 hard sets and 0 volume penalty
    const easyHistory: CompletedWorkout[] = [
      makeSession('wk-easy-1', 130, 'Upper Pull', [
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 12,
          totalReps: 120,
          topWeightLb: 55,
          volumeLb: 6600,
          effortRating: 6,
        },
      ]),
      makeSession('wk-easy-2', 140, 'Upper Pull', [
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 12,
          totalReps: 120,
          topWeightLb: 55,
          volumeLb: 6600,
          effortRating: null,
        },
      ]),
      // Hard sets older than 168h (175h ago) must also be excluded
      makeSession('wk-expired', 175, 'Upper Pull', [
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 20,
          totalReps: 200,
          topWeightLb: 65,
          volumeLb: 13000,
          effortRating: 9,
        },
      ]),
      // Malformed timestamp with high RPE must be excluded by Number.isFinite(completedMs)
      {
        ...makeSession('wk-bad-ts-hard', 10, 'Upper Pull', [
          {
            exerciseId: 'barbell_curl',
            name: 'Barbell Biceps Curl',
            trackingType: 'weight_reps',
            setsCompleted: 20,
            totalReps: 200,
            topWeightLb: 65,
            volumeLb: 13000,
            effortRating: 9,
          },
        ]),
        completedAt: 'invalid-date',
      },
    ];

    const easySummary = computeRecoverySummary(easyHistory, 'full_body', fixedNow);
    expect(easySummary.muscles.biceps.hardSets7d).toBe(0);
    expect(easySummary.muscles.biceps.volumePenaltyPct).toBe(0);
    expect(easySummary.muscles.biceps.readinessPct).toBe(100);

    // 20 hard sets at RPE 7 between 130h and 150h ago (beyond 120h acute decay, inside 168h rolling window)
    // Primary biceps gets 20.0 hard sets; secondary forearms gets 20 * 0.42 = 8.4 hard sets
    const highVolumeHistory: CompletedWorkout[] = [
      makeSession('wk-vol-1', 130, 'Upper Pull', [
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 10,
          totalReps: 100,
          topWeightLb: 65,
          volumeLb: 6500,
          effortRating: 7,
        },
      ]),
      makeSession('wk-vol-2', 150, 'Upper Pull', [
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 10,
          totalReps: 100,
          topWeightLb: 65,
          volumeLb: 6500,
          effortRating: 7,
        },
      ]),
    ];

    const highVolSummary = computeRecoverySummary(highVolumeHistory, 'full_body', fixedNow);
    expect(highVolSummary.muscles.biceps.hardSets7d).toBe(20);
    expect(highVolSummary.muscles.forearms.hardSets7d).toBe(8.4);
    expect(highVolSummary.muscles.biceps.volumePenaltyPct).toBeGreaterThan(0);
    expect(highVolSummary.muscles.biceps.volumePenaltyPct).toBeLessThanOrEqual(
      MAX_WEEKLY_VOLUME_PENALTY,
    );
    expect(highVolSummary.muscles.biceps.readinessPct).toBe(
      100 - highVolSummary.muscles.biceps.volumePenaltyPct,
    );
    // Secondary forearms (8.4 sets <= 16 threshold) takes no volume penalty
    expect(highVolSummary.muscles.forearms.volumePenaltyPct).toBe(0);
    expect(highVolSummary.muscles.forearms.readinessPct).toBe(100);

    // Custom threshold override works cleanly
    const relaxedSummary = computeRecoverySummary(highVolumeHistory, 'full_body', fixedNow, 3, {
      hardSetThreshold: WEEKLY_HARD_SET_SOFT_THRESHOLD + 10,
    });
    expect(relaxedSummary.muscles.biceps.volumePenaltyPct).toBe(0);
    expect(relaxedSummary.muscles.biceps.readinessPct).toBe(100);
  });

  it('fires systemic fatigue bleed only for compound lifts at RPE >= 8', () => {
    // 1. Isolation lift at RPE 10 -> ZERO systemic bleed on unrelated muscles
    const isolationRpe10 = computeRecoverySummary(
      [
        makeSession('wk-iso', 6, 'Upper Push', [
          {
            exerciseId: 'cable_triceps_pushdown',
            name: 'Cable Triceps Pushdown',
            trackingType: 'weight_reps',
            setsCompleted: 5,
            totalReps: 50,
            topWeightLb: 70,
            volumeLb: 3500,
            effortRating: 10,
          },
        ]),
      ],
      'full_body',
      fixedNow,
    );
    expect(isolationRpe10.systemicFatiguePct).toBe(0);
    expect(isolationRpe10.muscles.calves.readinessPct).toBe(100);

    // 2. Compound lift at RPE 7 -> ZERO systemic bleed
    const compoundRpe7 = computeRecoverySummary(
      [
        makeSession('wk-comp-7', 6, 'Lower Pull', [
          {
            exerciseId: 'barbell_deadlift',
            name: 'Deadlift',
            trackingType: 'weight_reps',
            setsCompleted: 5,
            totalReps: 25,
            topWeightLb: 275,
            volumeLb: 6875,
            effortRating: 7,
          },
        ]),
      ],
      'full_body',
      fixedNow,
    );
    expect(compoundRpe7.systemicFatiguePct).toBe(0);
    expect(compoundRpe7.muscles.biceps.readinessPct).toBe(100);
    expect(compoundRpe7.muscles.calves.readinessPct).toBe(100);

    // 3. Compound lift at RPE 9 -> applies small systemic bleed across all muscles (even non-primary calves/biceps)
    const compoundRpe9 = computeRecoverySummary(
      [
        makeSession('wk-comp-9', 6, 'Lower Pull', [
          {
            exerciseId: 'barbell_deadlift',
            name: 'Deadlift',
            trackingType: 'weight_reps',
            setsCompleted: 5,
            totalReps: 25,
            topWeightLb: 315,
            volumeLb: 7875,
            effortRating: 9,
          },
        ]),
      ],
      'full_body',
      fixedNow,
    );
    expect(compoundRpe9.systemicFatiguePct).toBeGreaterThan(0);
    expect(compoundRpe9.muscles.biceps.readinessPct).toBeLessThan(100);
    expect(compoundRpe9.muscles.calves.readinessPct).toBeLessThan(100);
    // Untrained muscles still report "Not recently trained" despite systemic tempering
    expect(compoundRpe9.muscles.biceps.lastTrainedLabel).toBe('Not recently trained');
  });

  it('clamps combined acute, systemic, MRV, and check-in adjustments to [12, 100] without mutating input history', () => {
    const older = makeSession('wk-extreme-1', 48, 'Lower Pull', [
      {
        exerciseId: 'barbell_deadlift',
        name: 'Deadlift',
        trackingType: 'weight_reps',
        setsCompleted: 12,
        totalReps: 60,
        topWeightLb: 315,
        volumeLb: 18900,
        effortRating: 10,
      },
    ]);
    const newer = makeSession('wk-extreme-2', 2, 'Lower Pull', [
      {
        exerciseId: 'barbell_deadlift',
        name: 'Deadlift',
        trackingType: 'weight_reps',
        setsCompleted: 12,
        totalReps: 60,
        topWeightLb: 315,
        volumeLb: 18900,
        effortRating: 10,
      },
    ]);

    const inputHistory = [older, newer];
    const extremeLow = computeRecoverySummary(inputHistory, 'full_body', fixedNow, 1);
    const extremeHigh = computeRecoverySummary([], 'full_body', fixedNow, 5);

    // Input array order must never be mutated
    expect(inputHistory[0].id).toBe('wk-extreme-1');
    expect(inputHistory[1].id).toBe('wk-extreme-2');

    for (const m of Object.values(extremeLow.muscles)) {
      expect(m.readinessPct).toBeGreaterThanOrEqual(12);
      expect(m.readinessPct).toBeLessThanOrEqual(100);
    }
    expect(extremeLow.muscles.hamstrings.readinessPct).toBe(12);
    expect(extremeLow.muscles.hamstrings.volumePenaltyPct).toBe(MAX_WEEKLY_VOLUME_PENALTY);

    for (const m of Object.values(extremeHigh.muscles)) {
      expect(m.readinessPct).toBeGreaterThanOrEqual(12);
      expect(m.readinessPct).toBeLessThanOrEqual(100);
    }
    expect(extremeHigh.muscles.chest.readinessPct).toBe(100);
  });
});

describe('Workout Generator Hardening (Ranking, Format, Equipment & Capped Progressions)', () => {
  const fixedNow = new Date('2026-12-29T18:00:00.000Z');

  it('orders candidates and remaining slots by readiness score descending with deterministic IDs', () => {
    // Heavily fatigue hamstrings/glutes/lower_back while leaving quads & upper body rested
    const baseRecovery = computeRecoverySummary([], 'push_pull_legs', fixedNow);
    const customRecovery = {
      ...baseRecovery,
      muscles: {
        ...baseRecovery.muscles,
        chest: { ...baseRecovery.muscles.chest, readinessPct: 98 },
        triceps: { ...baseRecovery.muscles.triceps, readinessPct: 20 },
        front_delts: { ...baseRecovery.muscles.front_delts, readinessPct: 95 },
        biceps: { ...baseRecovery.muscles.biceps, readinessPct: 95 },
        rear_delts: { ...baseRecovery.muscles.rear_delts, readinessPct: 25 },
        upper_back: { ...baseRecovery.muscles.upper_back, readinessPct: 25 },
        calves: { ...baseRecovery.muscles.calves, readinessPct: 100 },
        quads: { ...baseRecovery.muscles.quads, readinessPct: 92 },
        hamstrings: { ...baseRecovery.muscles.hamstrings, readinessPct: 18 },
      },
    };

    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      activeLocation: 'hotel',
      durationMinutes: 90, // 8 exercises -> triggers both pattern candidates AND remaining fallback sorting
      workoutFormat: 'push_pull_legs',
      locationEquipment: {
        ...DEFAULT_PLAN_SETTINGS.locationEquipment,
        hotel: ['dumbbells', 'bench', 'cable'],
      },
    };

    const runA = generateAdaptiveWorkout({
      plan,
      recovery: customRecovery,
      progressions: {},
      overrideFocus: 'Upper Pull',
      now: fixedNow,
    });
    const runB = generateAdaptiveWorkout({
      plan,
      recovery: customRecovery,
      progressions: {},
      overrideFocus: 'Upper Pull',
      now: fixedNow,
    });

    // Deterministic ordering and deterministic instanceIds when `now` is fixed
    expect(runA.exercises.map((e) => e.instanceId)).toEqual(
      runB.exercises.map((e) => e.instanceId),
    );

    // Within isolation_pull candidates (cable_face_pull [rear_delts 25, upper_back 25] vs db_hammer_curl [biceps 95, forearms 100]),
    // db_hammer_curl MUST beat cable_face_pull on readiness
    const pullIsolationIds = runA.exercises
      .filter((e) => EXERCISE_MAP[e.exerciseId]?.pattern === 'isolation_pull')
      .map((e) => e.exerciseId);
    expect(pullIsolationIds[0]).toBe('db_hammer_curl');

    // In remaining fill slots (non-warmup exercises outside Upper Pull blueprint), high-readiness chest/quads/calves
    // must appear ahead of fatigued hamstrings (18%)
    const chosenIds = runA.exercises.map((e) => e.exerciseId);
    const dbRdlIdx = chosenIds.indexOf('db_rdl');
    const inclinePressIdx = chosenIds.indexOf('db_incline_press');
    if (dbRdlIdx !== -1 && inclinePressIdx !== -1) {
      expect(inclinePressIdx).toBeLessThan(dbRdlIdx);
    }
  });

  it('honors workoutFormat full_body when overallScore >= 68, falls back when < 68, and respects overrideFocus', () => {
    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      workoutFormat: 'full_body',
    };

    // High overall readiness (>= 68) with one fatigued muscle -> selects 'Full Body' with clear recovery reason
    const freshRecovery = computeRecoverySummary([], 'full_body', fixedNow);
    const partialFatigueRecovery = {
      ...freshRecovery,
      overallScore: 84,
      recommendedFocus: 'Upper Push' as const,
      fatiguedMuscles: [
        { ...freshRecovery.muscles.hamstrings, readinessPct: 38, tier: 'recovering' as const },
      ],
    };

    const fullBodyWorkout = generateAdaptiveWorkout({
      plan,
      recovery: partialFatigueRecovery,
      progressions: {},
      now: fixedNow,
    });
    expect(fullBodyWorkout.title).toBe('Full Body');
    expect(fullBodyWorkout.adaptationReason.toLowerCase()).toContain('hamstrings');

    // Low overall readiness (< 68) -> falls back to recovery.recommendedFocus
    const fatiguedRecovery = {
      ...freshRecovery,
      overallScore: 55,
      recommendedFocus: 'Lower Push' as const,
    };
    const fallbackWorkout = generateAdaptiveWorkout({
      plan,
      recovery: fatiguedRecovery,
      progressions: {},
      now: fixedNow,
    });
    expect(fallbackWorkout.title).toBe('Lower Push');

    // Explicit overrideFocus always wins
    const overridden = generateAdaptiveWorkout({
      plan,
      recovery: partialFatigueRecovery,
      progressions: {},
      overrideFocus: 'Upper Pull',
      now: fixedNow,
    });
    expect(overridden.title).toBe('Upper Pull');
  });

  it('detects usesGear accurately for multi-equipment arrays even when bodyweight appears first', () => {
    const recovery = computeRecoverySummary([], 'full_body', fixedNow);
    const baseEx = EXERCISE_MAP['tempo_pushups'];
    const pureBodyweight = { ...baseEx, id: 'test_bw', requiredEquipment: ['bodyweight' as const] };
    const multiGear = {
      ...baseEx,
      id: 'test_bw_plus_gear',
      requiredEquipment: ['bodyweight' as const, 'pullup_bar' as const],
    };

    const bwScore = scoreExerciseCandidate(pureBodyweight, recovery, ['pullup_bar'], false, 0);
    const gearScore = scoreExerciseCandidate(multiGear, recovery, ['pullup_bar'], false, 0);
    expect(gearScore - bwScore).toBe(18);
  });

  it('preserves both locationCapNote and prior progression note, and never caps barbell from plates_lb', () => {
    const recovery = computeRecoverySummary([], 'full_body', fixedNow);
    const homeDumbbellInventory: LocationInventoryAssignment[] = [
      {
        id: makeAssignmentId('home', 'standard', 'dumbbells'),
        locationId: 'home',
        equipmentType: 'standard',
        equipmentId: 'dumbbells',
        resistanceConfig: {
          kind: 'weights_lb',
          weightsLb: [5, 10, 15, 20, 25, 30, 35],
          minWeightLb: 5,
          maxWeightLb: 35,
        },
        assignedAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      },
      {
        id: makeAssignmentId('home', 'standard', 'bench'),
        locationId: 'home',
        equipmentType: 'standard',
        equipmentId: 'bench',
        assignedAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      },
    ];

    const barbellPlatesInventory: LocationInventoryAssignment[] = [
      {
        id: makeAssignmentId('home', 'standard', 'barbell'),
        locationId: 'home',
        equipmentType: 'standard',
        equipmentId: 'barbell',
        assignedAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      },
      {
        id: makeAssignmentId('home', 'standard', 'plates'),
        locationId: 'home',
        equipmentType: 'standard',
        equipmentId: 'plates',
        resistanceConfig: {
          kind: 'plates_lb',
          weightsLb: [2.5, 5, 10, 25, 35, 45],
        },
        assignedAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      },
    ];

    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      activeLocation: 'home',
      workoutFormat: 'push_pull_legs',
    };

    const progressions = {
      db_incline_press: {
        exerciseId: 'db_incline_press',
        recommendedWeightLb: 75,
        recommendedReps: 8,
        lastEffort: 7,
        lastPerformedAt: fixedNow.toISOString(),
        lastNote: 'Effort 7/10 in sweet spot — nudged next target by +5 lb.',
      },
      barbell_deadlift: {
        exerciseId: 'barbell_deadlift',
        recommendedWeightLb: 265,
        recommendedReps: 6,
        lastEffort: 7,
        lastPerformedAt: fixedNow.toISOString(),
        lastNote: 'Strong lockouts.',
      },
    };

    const pushWorkout = generateAdaptiveWorkout({
      plan,
      recovery,
      progressions,
      locationInventory: homeDumbbellInventory,
      overrideFocus: 'Upper Push',
      now: fixedNow,
    });

    const dbPress = pushWorkout.exercises.find((e) => e.exerciseId === 'db_incline_press');
    expect(dbPress).toBeDefined();
    expect(dbPress?.targetWeightLb).toBe(35);
    expect(dbPress?.locationCapLb).toBe(35);
    expect(dbPress?.adaptationNote).toContain('Capped to 35 lb based on Home inventory.');
    expect(dbPress?.adaptationNote).toContain(
      'Effort 7/10 in sweet spot — nudged next target by +5 lb.',
    );

    // Barbell lift with plates_lb (max single plate 45 lb) MUST NOT be capped to 45 lb
    const pullWorkout = generateAdaptiveWorkout({
      plan,
      recovery,
      progressions,
      locationInventory: barbellPlatesInventory,
      overrideFocus: 'Lower Pull',
      now: fixedNow,
    });
    const deadliftEx = pullWorkout.exercises.find((e) => e.exerciseId === 'barbell_deadlift');
    expect(deadliftEx).toBeDefined();
    expect(deadliftEx?.targetWeightLb).toBe(265);
    expect(deadliftEx?.locationCapLb).toBeUndefined();
  });

  it('prevents a hotel/home location-capped session from overwriting a higher gym progression baseline', () => {
    useWorkoutStore.getState().resetDemoData();

    // Establish an 80 lb gym progression for db_floor_press
    useWorkoutStore.setState((state) => ({
      progressions: {
        ...state.progressions,
        db_floor_press: {
          exerciseId: 'db_floor_press',
          recommendedWeightLb: 80,
          recommendedReps: 8,
          lastEffort: 7,
          lastPerformedAt: fixedNow.toISOString(),
          lastNote: 'Gym baseline 80 lb.',
        },
      },
    }));

    // Cap Home dumbbells at 35 lb and switch to Home
    const homeDbId = makeAssignmentId('home', 'standard', 'dumbbells');
    useWorkoutStore.getState().updateAssignmentConfig(homeDbId, '', {
      kind: 'weights_lb',
      weightsLb: [5, 10, 15, 20, 25, 30, 35],
      minWeightLb: 5,
      maxWeightLb: 35,
    });
    useWorkoutStore.getState().setActiveLocation('home');
    useWorkoutStore.getState().regenerateWorkout('Upper Push');

    const cappedEx = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.exerciseId === 'db_floor_press');
    expect(cappedEx).toBeDefined();
    expect(cappedEx?.targetWeightLb).toBe(35);
    expect(cappedEx?.locationCapLb).toBe(35);

    // Log sets at the 35 lb Home cap and submit effort 7
    for (const s of cappedEx!.sets) {
      useWorkoutStore.getState().logSet(cappedEx!.instanceId, s.setNumber, 8, 35);
    }
    useWorkoutStore.getState().submitExerciseEffort(cappedEx!.instanceId, 7);

    // Uncapped 80 lb gym baseline MUST be preserved — never downgraded to 40 lb!
    expect(useWorkoutStore.getState().progressions['db_floor_press']?.recommendedWeightLb).toBe(
      80,
    );
    expect(useWorkoutStore.getState().progressions['db_floor_press']?.lastNote).toContain(
      'preserved your 80 lb target',
    );
  });
});

describe('Stage 3 Sync Audit — 168h Window, locationCapLb & focusOverride Serialization', () => {
  const fixedNow = new Date('2026-12-29T18:00:00.000Z');

  it('round-trips 120h–168h workouts through Firestore mappers and keeps them in hardSets7d / volumePenaltyPct', () => {
    const cutoffISO = getRecoveryWindowCutoffISO(fixedNow);
    const completed145hAgo = new Date(fixedNow.getTime() - 145 * 60 * 60 * 1000);
    const completed150hAgo = new Date(fixedNow.getTime() - 150 * 60 * 60 * 1000);

    // 1. Verify 145h & 150h sessions sit inside the 168h+1h Firestore query window
    expect(completed145hAgo.toISOString() >= cutoffISO).toBe(true);
    expect(completed150hAgo.toISOString() >= cutoffISO).toBe(true);

    const w1: CompletedWorkout = {
      id: 'wk-145h',
      sourceWorkoutId: 'wk-145h',
      title: 'Upper Pull',
      completedAt: completed145hAgo.toISOString(),
      dateISO: completed145hAgo.toISOString().slice(0, 10),
      durationMinutes: 45,
      totalVolumeLb: 6500,
      exerciseCount: 1,
      locationId: 'gym',
      averageEffort: 8,
      exercises: [
        {
          exerciseId: 'barbell_curl',
          name: 'Barbell Biceps Curl',
          trackingType: 'weight_reps',
          setsCompleted: 10,
          totalReps: 100,
          topWeightLb: 65,
          volumeLb: 6500,
          effortRating: 8,
        },
      ],
    };

    const w2: CompletedWorkout = {
      ...w1,
      id: 'wk-150h',
      sourceWorkoutId: 'wk-150h',
      completedAt: completed150hAgo.toISOString(),
      dateISO: completed150hAgo.toISOString().slice(0, 10),
    };

    // Round-trip via ISO string AND Firestore Timestamp-like `{ toDate }` object
    const doc1 = completedWorkoutToFirestore(w1);
    const hydrated1 = completedWorkoutFromFirestore('wk-145h', doc1);
    const doc2 = {
      ...completedWorkoutToFirestore(w2),
      completedAt: { toDate: () => completed150hAgo },
    };
    const hydrated2 = completedWorkoutFromFirestore('wk-150h', doc2);

    // Malformed timestamp must not fabricate a fake "now" timestamp or NaN dateISO
    const malformed = completedWorkoutFromFirestore('wk-bad', {
      ...doc1,
      id: 'wk-bad',
      sourceWorkoutId: 'wk-bad',
      completedAt: 'not-a-date',
      dateISO: undefined,
    });
    expect(malformed.completedAt).toBe('');
    expect(malformed.dateISO).not.toContain('NaN');
    expect(normalizeTimestampISO('2026-12-23T12:00:00-05:00')).toBe('2026-12-23T17:00:00.000Z');
    expect(normalizeTimestampISO('bad-input', 'FALLBACK')).toBe('FALLBACK');

    // Feed round-tripped sessions (plus malformed doc) into recovery engine
    const summary = computeRecoverySummary(
      [hydrated1, hydrated2, malformed],
      'full_body',
      fixedNow,
    );
    expect(summary.muscles.biceps.hardSets7d).toBe(20);
    expect(summary.muscles.biceps.volumePenaltyPct).toBeGreaterThan(0);
    expect(summary.muscles.biceps.readinessPct).toBe(
      100 - summary.muscles.biceps.volumePenaltyPct,
    );
  });

  it('round-trips locationCapLb through Firestore mappers and preserves genuine PRs while blocking downgrades', () => {
    const recovery = computeRecoverySummary([], 'full_body', fixedNow);
    const homeInv: LocationInventoryAssignment[] = [
      {
        id: makeAssignmentId('home', 'standard', 'dumbbells'),
        locationId: 'home',
        equipmentType: 'standard',
        equipmentId: 'dumbbells',
        resistanceConfig: {
          kind: 'weights_lb',
          weightsLb: [5, 10, 20, 30, 40, 50],
          minWeightLb: 5,
          maxWeightLb: 50,
        },
        assignedAt: fixedNow.toISOString(),
        updatedAt: fixedNow.toISOString(),
      },
    ];
    const plan: PlanSettings = {
      ...DEFAULT_PLAN_SETTINGS,
      activeLocation: 'home',
      workoutFormat: 'push_pull_legs',
    };
    const workout = generateAdaptiveWorkout({
      plan,
      recovery,
      progressions: {
        db_floor_press: {
          exerciseId: 'db_floor_press',
          recommendedWeightLb: 55,
          recommendedReps: 8,
          lastEffort: 7,
          lastPerformedAt: fixedNow.toISOString(),
          lastNote: 'Gym 55 lb baseline.',
        },
      },
      locationInventory: homeInv,
      overrideFocus: 'Upper Push',
      now: fixedNow,
    });

    // Serialize -> Deserialize round-trip keeps locationCapLb intact and strips undefined on uncapped lifts
    const serialized = activeWorkoutToFirestore(workout);
    const deserialized = activeWorkoutFromFirestore(serialized);
    const capped = deserialized.exercises.find((e) => e.exerciseId === 'db_floor_press');
    expect(capped?.locationCapLb).toBe(50);
    expect(capped?.targetWeightLb).toBe(50);

    // Reconciliation guard rejects older remote snapshots and pending local writes
    expect(
      shouldAcceptRemoteUpdate({
        localUpdatedAt: '2026-12-29T18:05:00.000Z',
        remoteUpdatedAt: '2026-12-29T18:00:00.000Z',
        hasPendingLocalWrites: false,
      }),
    ).toBe(false);

    // Genuine PR gain while still <= locationCapLb (50 lb at RPE 4 -> +10 lb = 60 lb >= 55 lb baseline)
    // MUST NOT be blocked by the downgrade guard
    useWorkoutStore.getState().resetDemoData();
    useWorkoutStore.setState((state) => ({
      activeWorkout: deserialized,
      progressions: {
        ...state.progressions,
        db_floor_press: {
          exerciseId: 'db_floor_press',
          recommendedWeightLb: 55,
          recommendedReps: 8,
          lastEffort: 7,
          lastPerformedAt: fixedNow.toISOString(),
          lastNote: 'Gym 55 lb baseline.',
        },
      },
    }));

    for (const s of capped!.sets) {
      useWorkoutStore.getState().logSet(capped!.instanceId, s.setNumber, 8, 50);
    }
    useWorkoutStore.getState().submitExerciseEffort(capped!.instanceId, 4);
    expect(useWorkoutStore.getState().progressions['db_floor_press']?.recommendedWeightLb).toBe(
      60,
    );
  });

  it('clears focusOverride cleanly across account switches, workout format changes, and resetDemoData', () => {
    useWorkoutStore.getState().resetDemoData();
    useWorkoutStore.getState().regenerateWorkout('Lower Pull');
    expect(useWorkoutStore.getState().focusOverride).toBe('Lower Pull');

    // Switching into a cloud account must not leak guest focusOverride
    useWorkoutStore.getState().connectCloudAccount('uid-alice');
    expect(useWorkoutStore.getState().focusOverride).toBeNull();

    // Setting override inside Alice must not leak to Bob
    useWorkoutStore.getState().regenerateWorkout('Upper Push');
    expect(useWorkoutStore.getState().focusOverride).toBe('Upper Push');

    useWorkoutStore.getState().connectCloudAccount('uid-bob');
    expect(useWorkoutStore.getState().focusOverride).toBeNull();

    // Changing workoutFormat clears any active focusOverride
    useWorkoutStore.getState().regenerateWorkout('Lower Push');
    expect(useWorkoutStore.getState().focusOverride).toBe('Lower Push');
    useWorkoutStore.getState().updatePlan({ workoutFormat: 'full_body' });
    expect(useWorkoutStore.getState().focusOverride).toBeNull();

    // Signing out clears cloud account state and resetDemoData clears focusOverride
    useWorkoutStore.getState().disconnectCloudAccount();
    useWorkoutStore.getState().resetDemoData();
    expect(useWorkoutStore.getState().focusOverride).toBeNull();
  });
});

describe('Active Workout Set Removal & iOS Scroll Lock Cleanup', () => {
  beforeEach(() => {
    useWorkoutStore.getState().resetDemoData();
  });

  it('removes a set, re-indexes set numbers, enforces the minimum-1-set guard, and preserves completedSets-only recovery math', () => {
    // Pick a weighted exercise with at least 3 sets
    const store = useWorkoutStore.getState();
    const target = store.activeWorkout.exercises.find(
      (ex) => ex.trackingType === 'weight_reps' && ex.sets.length >= 3,
    );
    expect(target).toBeDefined();
    if (!target) return;

    // Normalize target to exactly 3 sets so assertions are exact
    const threeSets = target.sets.slice(0, 3).map((s, idx) => ({
      ...s,
      setNumber: idx + 1,
      actualReps: 8,
      actualWeightLb: 135,
      completed: false,
      completedAt: undefined,
    }));
    useWorkoutStore.setState((state) => ({
      history: [],
      activeWorkout: {
        ...state.activeWorkout,
        exercises: state.activeWorkout.exercises.map((ex) =>
          ex.instanceId === target.instanceId
            ? { ...ex, plannedSets: 3, sets: threeSets }
            : ex,
        ),
      },
    }));

    // Log Set 1 and Set 2, then remove uncompleted Set 3 -> reduces 3 sets to 2 and marks exercise complete
    useWorkoutStore.getState().logSet(target.instanceId, 1, 8, 135);
    useWorkoutStore.getState().logSet(target.instanceId, 2, 8, 135);
    const removeThird = useWorkoutStore.getState().removeSet(target.instanceId, 3);
    expect(removeThird).toEqual({ removed: true, allSetsCompleted: true });

    const afterRemoveThird = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.instanceId === target.instanceId)!;
    expect(afterRemoveThird.plannedSets).toBe(2);
    expect(afterRemoveThird.sets.map((s) => s.setNumber)).toEqual([1, 2]);
    expect(afterRemoveThird.sets.every((s) => s.completed)).toBe(true);

    // Removing Set 1 leaves 1 set re-indexed as Set 1
    const removeFirst = useWorkoutStore.getState().removeSet(target.instanceId, 1);
    expect(removeFirst).toEqual({ removed: true, allSetsCompleted: true });

    const afterRemoveFirst = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.instanceId === target.instanceId)!;
    expect(afterRemoveFirst.plannedSets).toBe(1);
    expect(afterRemoveFirst.sets.map((s) => s.setNumber)).toEqual([1]);

    // Minimum-1-set guard: cannot remove the final remaining set
    const blockedRemove = useWorkoutStore.getState().removeSet(target.instanceId, 1);
    expect(blockedRemove).toEqual({ removed: false, allSetsCompleted: false });
    const afterBlocked = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.instanceId === target.instanceId)!;
    expect(afterBlocked.sets).toHaveLength(1);
    expect(afterBlocked.plannedSets).toBe(1);

    // Verify completed workout + recovery math with a clean 3->2 set reduction vs 3 full sets
    useWorkoutStore.getState().resetDemoData();
    const freshTarget = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find(
        (ex) => ex.trackingType === 'weight_reps' && ex.sets.length >= 3,
      )!;
    const baseSets = freshTarget.sets.slice(0, 3).map((s, idx) => ({
      ...s,
      setNumber: idx + 1,
      actualReps: 10,
      actualWeightLb: 100,
      completed: false,
      completedAt: undefined,
    }));
    useWorkoutStore.setState((state) => ({
      history: [],
      activeWorkout: {
        ...state.activeWorkout,
        exercises: state.activeWorkout.exercises.map((ex) =>
          ex.instanceId === freshTarget.instanceId
            ? { ...ex, plannedSets: 3, sets: baseSets }
            : ex,
        ),
      },
    }));

    // Log 2 sets, remove uncompleted 3rd set, submit effort, complete workout
    useWorkoutStore.getState().logSet(freshTarget.instanceId, 1, 10, 100);
    useWorkoutStore.getState().logSet(freshTarget.instanceId, 2, 10, 100);
    useWorkoutStore.getState().removeSet(freshTarget.instanceId, 3);
    useWorkoutStore.getState().submitExerciseEffort(freshTarget.instanceId, 8);
    const savedTwoSets = useWorkoutStore.getState().completeWorkout();

    expect(savedTwoSets).not.toBeNull();
    expect(savedTwoSets!.exercises).toHaveLength(1);
    expect(savedTwoSets!.exercises[0].setsCompleted).toBe(2);
    expect(savedTwoSets!.exercises[0].completedSets?.map((s) => s.setNumber)).toEqual([1, 2]);
    expect(savedTwoSets!.totalVolumeLb).toBe(2000);

    // Compare recovery readiness: 2 completed sets must create less primary fatigue than 3 completed sets
    const def = EXERCISE_MAP[freshTarget.exerciseId];
    const primaryMuscle = def.primaryMuscles[0];
    const now = new Date(savedTwoSets!.completedAt);
    const twoSetRecovery = computeRecoverySummary([savedTwoSets!], 'full_body', now);
    const threeSetWorkout: CompletedWorkout = {
      ...savedTwoSets!,
      id: 'wk-three-sets-compare',
      exercises: [
        {
          ...savedTwoSets!.exercises[0],
          setsCompleted: 3,
          totalReps: 30,
          volumeLb: 3000,
          completedSets: [
            ...savedTwoSets!.exercises[0].completedSets!,
            {
              setNumber: 3,
              actualReps: 10,
              actualWeightLb: 100,
              completed: true,
              completedAt: savedTwoSets!.completedAt,
            },
          ],
        },
      ],
    };
    const threeSetRecovery = computeRecoverySummary([threeSetWorkout], 'full_body', now);
    expect(twoSetRecovery.muscles[primaryMuscle].readinessPct).toBeGreaterThan(
      threeSetRecovery.muscles[primaryMuscle].readinessPct,
    );
  });

  it('ref-counts overlapping modal scroll locks and clears overflow even when modals close out of order', () => {
    const makeStyle = () => {
      const store: Record<string, string> = {};
      return {
        get overflow() {
          return store.overflow ?? '';
        },
        set overflow(val: string) {
          store.overflow = val;
        },
        removeProperty(prop: string) {
          delete store[prop];
        },
      };
    };

    const mockDoc = {
      documentElement: { style: makeStyle() },
      body: { style: makeStyle() },
    };

    const originalDoc = globalThis.document;
    Object.defineProperty(globalThis, 'document', {
      value: mockDoc,
      configurable: true,
      writable: true,
    });

    try {
      resetScrollLock();
      expect(getActiveScrollLockCount()).toBe(0);

      // Simulate DailyReadinessSheet opening -> ExerciseLogModal opening before first finishes closing
      const releaseSheetA = acquireScrollLock();
      expect(getActiveScrollLockCount()).toBe(1);
      expect(mockDoc.body.style.overflow).toBe('hidden');
      expect(mockDoc.documentElement.style.overflow).toBe('hidden');

      const releaseSheetB = acquireScrollLock();
      expect(getActiveScrollLockCount()).toBe(2);

      // Close Sheet A first (FIFO out-of-order) -> scroll remains locked for Sheet B
      releaseSheetA();
      // Idempotent second release must not underflow
      releaseSheetA();
      expect(getActiveScrollLockCount()).toBe(1);
      expect(mockDoc.body.style.overflow).toBe('hidden');

      // Close Sheet B -> overflow strictly cleared on both html & body (never stuck at 'hidden')
      releaseSheetB();
      expect(getActiveScrollLockCount()).toBe(0);
      expect(mockDoc.body.style.overflow).toBe('');
      expect(mockDoc.documentElement.style.overflow).toBe('');
    } finally {
      resetScrollLock();
      Object.defineProperty(globalThis, 'document', {
        value: originalDoc,
        configurable: true,
        writable: true,
      });
    }
  });
});

describe('Replace Exercise (In-Place Swap, Progression/Cap Seeding & Guards)', () => {
  beforeEach(() => {
    useWorkoutStore.getState().resetDemoData();
  });

  it('swaps an exercise in place, preserves set count, seeds progression + locationCapLb, and leaves history/recovery untouched', () => {
    const fixedNow = new Date('2026-12-30T12:00:00.000Z');
    const historyBefore = useWorkoutStore.getState().history;
    const recoveryBefore = computeRecoverySummary(historyBefore, 'full_body', fixedNow);

    // Put active workout in Hotel with a 50 lb dumbbell cap and a saved 65 lb baseline on db_floor_press
    const hotelDbAssignment: LocationInventoryAssignment = {
      id: makeAssignmentId('hotel', 'standard', 'dumbbells'),
      locationId: 'hotel',
      equipmentType: 'standard',
      equipmentId: 'dumbbells',
      resistanceConfig: {
        kind: 'weights_lb',
        weightsLb: [10, 20, 30, 40, 50],
        minWeightLb: 10,
        maxWeightLb: 50,
      },
      assignedAt: fixedNow.toISOString(),
      updatedAt: fixedNow.toISOString(),
    };

    useWorkoutStore.getState().setActiveLocation('hotel');
    const workout = useWorkoutStore.getState().activeWorkout;
    const slotIdx = workout.exercises.findIndex((e) => e.exerciseId !== 'db_floor_press');
    expect(slotIdx).toBeGreaterThanOrEqual(0);
    const original = workout.exercises[slotIdx];
    const originalSetCount = original.sets.length;

    useWorkoutStore.setState((state) => ({
      locationInventory: [
        ...state.locationInventory.filter((a) => a.id !== hotelDbAssignment.id),
        hotelDbAssignment,
      ],
      progressions: {
        ...state.progressions,
        db_floor_press: {
          exerciseId: 'db_floor_press',
          recommendedWeightLb: 65,
          recommendedReps: 10,
          lastEffort: 7,
          lastPerformedAt: fixedNow.toISOString(),
          lastNote: 'Gym 65 lb baseline.',
        },
      },
    }));

    const result = useWorkoutStore
      .getState()
      .replaceExercise(original.instanceId, 'db_floor_press');
    expect(result).toEqual({ replaced: true });

    const afterState = useWorkoutStore.getState();
    const swapped = afterState.activeWorkout.exercises[slotIdx];
    // Swapped in place at exact index and instanceId, preserving set count
    expect(swapped.instanceId).toBe(original.instanceId);
    expect(swapped.exerciseId).toBe('db_floor_press');
    expect(swapped.name).toBe('Dumbbell Floor Press');
    expect(swapped.plannedSets).toBe(originalSetCount);
    expect(swapped.sets).toHaveLength(originalSetCount);
    expect(swapped.sets.map((s) => s.setNumber)).toEqual(
      Array.from({ length: originalSetCount }, (_, i) => i + 1),
    );
    expect(swapped.sets.every((s) => !s.completed)).toBe(true);

    // Seeded reps from progression (10) and weight capped by Hotel inventory (50 lb < 65 lb)
    expect(swapped.targetReps).toBe(10);
    expect(swapped.targetWeightLb).toBe(50);
    expect(swapped.locationCapLb).toBe(50);
    expect(swapped.sets[0].actualReps).toBe(10);
    expect(swapped.sets[0].actualWeightLb).toBe(50);
    expect(swapped.adaptationNote).toContain('50 lb');
    expect(swapped.adaptationNote).toContain('Gym 65 lb baseline.');

    // Completed history and 168h recovery are completely untouched until workout completion
    expect(afterState.history).toEqual(historyBefore);
    const recoveryAfter = computeRecoverySummary(afterState.history, 'full_body', fixedNow);
    expect(recoveryAfter.overallScore).toBe(recoveryBefore.overallScore);
    expect(recoveryAfter.muscles.chest.readinessPct).toBe(
      recoveryBefore.muscles.chest.readinessPct,
    );
  });

  it('guards against silently replacing an exercise that already has completed sets', () => {
    const workout = useWorkoutStore.getState().activeWorkout;
    const target = workout.exercises.find((e) => e.exerciseId !== 'barbell_bench_press')!;
    const replacementId =
      target.exerciseId === 'tempo_pushups' ? 'db_floor_press' : 'tempo_pushups';

    // Log Set 1 so the exercise now has completed work
    useWorkoutStore.getState().logSet(target.instanceId, 1, 8, 100);

    const blocked = useWorkoutStore
      .getState()
      .replaceExercise(target.instanceId, replacementId);
    expect(blocked).toEqual({ replaced: false, reason: 'has_completed_sets' });

    // Original exercise and its logged Set 1 remain intact
    const current = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => e.instanceId === target.instanceId)!;
    expect(current.exerciseId).toBe(target.exerciseId);
    expect(current.sets[0].completed).toBe(true);
    expect(current.sets[0].actualReps).toBe(8);

    // Same-exercise swap is also a safe no-op
    const freshEx = useWorkoutStore
      .getState()
      .activeWorkout.exercises.find((e) => !e.sets.some((s) => s.completed))!;
    expect(
      useWorkoutStore.getState().replaceExercise(freshEx.instanceId, freshEx.exerciseId),
    ).toEqual({ replaced: false, reason: 'same_exercise' });
  });

  it('persists PlanView slot replacement across Start Workout check-in, subsequent sessions, and Firestore mappers while keeping no_equipment safe', () => {
    const fixedNow = new Date('2026-12-30T15:00:00.000Z');
    useWorkoutStore.getState().regenerateWorkout('Upper Push');
    const initialWorkout = useWorkoutStore.getState().activeWorkout;
    const historyBefore = useWorkoutStore.getState().history;

    // Pick slot 1 and seed a distinct progression baseline on db_incline_press
    const slotIndex = 1;
    const replacementId =
      initialWorkout.exercises[slotIndex].exerciseId === 'db_incline_press'
        ? 'cable_chest_press'
        : 'db_incline_press';
    const expectedWeight = replacementId === 'db_incline_press' ? 75 : 55;

    useWorkoutStore.setState((state) => ({
      progressions: {
        ...state.progressions,
        [replacementId]: {
          exerciseId: replacementId,
          recommendedWeightLb: expectedWeight,
          recommendedReps: 11,
          lastEffort: 7,
          lastPerformedAt: fixedNow.toISOString(),
          lastNote: `Saved ${expectedWeight} lb baseline.`,
        },
      },
    }));

    // Replace slot in PlanView
    const planSwap = useWorkoutStore.getState().replacePlanExercise(slotIndex, replacementId);
    expect(planSwap).toEqual({ replaced: true });

    const afterPlanSwap = useWorkoutStore.getState();
    expect(afterPlanSwap.plan.exerciseSlotOverrides?.['Upper Push']?.[String(slotIndex)]).toBe(
      replacementId,
    );
    expect(afterPlanSwap.activeWorkout.exercises[slotIndex].exerciseId).toBe(replacementId);
    expect(afterPlanSwap.activeWorkout.exercises[slotIndex].targetWeightLb).toBe(expectedWeight);
    expect(afterPlanSwap.activeWorkout.exercises[slotIndex].targetReps).toBe(11);
    expect(afterPlanSwap.history).toEqual(historyBefore);

    // Round-trip PlanSettings with exerciseSlotOverrides through Firestore mappers
    const serializedPlan = planToFirestore(afterPlanSwap.plan);
    const deserializedPlan = planFromFirestore(serializedPlan);
    expect(deserializedPlan.exerciseSlotOverrides?.['Upper Push']?.[String(slotIndex)]).toBe(
      replacementId,
    );

    // Start Workout via pre-workout readiness check-in MUST preserve the PlanView replacement & progression
    useWorkoutStore
      .getState()
      .setDailyReadinessRating(4, getLocalDateISO(), { startSession: true });
    const startedWorkout = useWorkoutStore.getState().activeWorkout;
    expect(startedWorkout.startedAt).not.toBeNull();
    expect(startedWorkout.exercises[slotIndex].exerciseId).toBe(replacementId);
    expect(startedWorkout.exercises[slotIndex].targetWeightLb).toBe(expectedWeight);
    expect(startedWorkout.exercises[slotIndex].targetReps).toBe(11);

    // Subsequent Upper Push generation also preserves the pinned slot and progressions lookup
    const subsequent = generateAdaptiveWorkout({
      plan: deserializedPlan,
      recovery: computeRecoverySummary([], 'push_pull_legs', fixedNow),
      progressions: useWorkoutStore.getState().progressions,
      locationInventory: useWorkoutStore.getState().locationInventory,
      overrideFocus: 'Upper Push',
      now: fixedNow,
    });
    expect(subsequent.exercises[slotIndex].exerciseId).toBe(replacementId);
    expect(subsequent.exercises[slotIndex].targetWeightLb).toBe(expectedWeight);

    // Under no_equipment, incompatible gym overrides are safely ignored (pure bodyweight invariant preserved)
    const noEquipWorkout = generateAdaptiveWorkout({
      plan: { ...deserializedPlan, activeLocation: 'no_equipment' },
      recovery: computeRecoverySummary([], 'push_pull_legs', fixedNow),
      progressions: useWorkoutStore.getState().progressions,
      overrideFocus: 'Upper Push',
      now: fixedNow,
    });
    for (const ex of noEquipWorkout.exercises) {
      const def = EXERCISE_MAP[ex.exerciseId];
      expect(
        def.requiredEquipment.length === 0 ||
          (def.requiredEquipment.length === 1 && def.requiredEquipment[0] === 'bodyweight'),
      ).toBe(true);
    }

    // Completed-sets guard also blocks replacePlanExercise once a set is logged in that slot
    useWorkoutStore
      .getState()
      .logSet(startedWorkout.exercises[slotIndex].instanceId, 1, 11, expectedWeight);
    expect(useWorkoutStore.getState().replacePlanExercise(slotIndex, 'tempo_pushups')).toEqual({
      replaced: false,
      reason: 'has_completed_sets',
    });
  });

  it('preserves pre-start mid-session replaceExercise swaps across the pre-workout readiness check-in', () => {
    useWorkoutStore.getState().regenerateWorkout('Upper Push');
    const workout = useWorkoutStore.getState().activeWorkout;
    const slotIdx = 1;
    const original = workout.exercises[slotIdx];
    const swapId =
      original.exerciseId === 'db_floor_press' ? 'tempo_pushups' : 'db_floor_press';

    const swapRes = useWorkoutStore.getState().replaceExercise(original.instanceId, swapId);
    expect(swapRes).toEqual({ replaced: true });

    // Launching session through DailyReadinessSheet check-in keeps the pre-start swap intact
    useWorkoutStore
      .getState()
      .setDailyReadinessRating(3, getLocalDateISO(), { startSession: true });
    const started = useWorkoutStore.getState().activeWorkout;
    expect(started.startedAt).not.toBeNull();
    expect(started.exercises[slotIdx].exerciseId).toBe(swapId);
  });
});

describe('Versioned JSON Backup Export & Restore', () => {
  beforeEach(() => {
    useWorkoutStore.getState().resetDemoData();
  });

  it('round-trips export -> validate -> restore preserving plan, overrides, progressions, locationCapLb, activeWorkout, and completedWorkouts while stripping pendingPhotoDataUrl', () => {
    const fixedNow = new Date('2026-12-31T18:00:00.000Z');

    // Configure rich custom state: custom equipment with pendingPhotoDataUrl, Hotel cap, Plan slot override, focusOverride, and completed history
    useWorkoutStore.getState().setActiveLocation('hotel');
    useWorkoutStore.getState().regenerateWorkout('Upper Push');

    const hotelDbAssignment: LocationInventoryAssignment = {
      id: makeAssignmentId('hotel', 'standard', 'dumbbells'),
      locationId: 'hotel',
      equipmentType: 'standard',
      equipmentId: 'dumbbells',
      resistanceConfig: {
        kind: 'weights_lb',
        weightsLb: [10, 20, 30, 40, 50],
        minWeightLb: 10,
        maxWeightLb: 50,
      },
      assignedAt: fixedNow.toISOString(),
      updatedAt: fixedNow.toISOString(),
    };

    const customWithBlob: CustomEquipmentItem = {
      id: 'eq-custom-rings',
      ownerUid: 'local',
      title: 'Travel Gymnastic Rings',
      description: 'Wood rings with cam buckle straps',
      category: 'rope_suspension',
      capabilityTag: 'pullup_bar',
      specs: '28mm birch',
      photoPath: 'users/uid-1/customEquipment/eq-custom-rings.jpg',
      photoUrl: 'https://example.com/rings.jpg',
      pendingPhotoDataUrl: 'data:image/jpeg;base64,HUGE_INLINE_BLOB_SHOULD_BE_STRIPPED',
      createdAt: fixedNow.toISOString(),
      updatedAt: fixedNow.toISOString(),
    };

    useWorkoutStore.getState().upsertCustomEquipment(customWithBlob, [
      { locationId: 'hotel', configNote: 'Door anchor setup' },
    ]);

    useWorkoutStore.setState((state) => ({
      locationInventory: [
        ...state.locationInventory.filter((a) => a.id !== hotelDbAssignment.id),
        hotelDbAssignment,
      ],
      progressions: {
        ...state.progressions,
        db_floor_press: {
          exerciseId: 'db_floor_press',
          recommendedWeightLb: 65,
          recommendedReps: 10,
          lastEffort: 7,
          lastPerformedAt: fixedNow.toISOString(),
          lastNote: 'Gym 65 lb baseline.',
        },
      },
      dailyReadinessByDate: { '2026-12-31': 4 },
    }));

    const slotIndex = 1;
    useWorkoutStore.getState().replacePlanExercise(slotIndex, 'db_floor_press');

    const snapshotBefore = useWorkoutStore.getState();
    const payload = exportBackupPayload(
      {
        plan: snapshotBefore.plan,
        locationInventory: snapshotBefore.locationInventory,
        customEquipment: snapshotBefore.customEquipment,
        progressions: snapshotBefore.progressions,
        activeWorkout: snapshotBefore.activeWorkout,
        history: snapshotBefore.history,
        dailyReadinessByDate: snapshotBefore.dailyReadinessByDate,
        focusOverride: snapshotBefore.focusOverride,
      },
      fixedNow,
    );

    expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(payload.app).toBe(BACKUP_APP_ID);
    expect(payload.exportedAt).toBe(fixedNow.toISOString());
    expect(getBackupFilename(new Date('2026-12-31T12:00:00'))).toBe(
      'workout-wise-backup-2026-12-31.json',
    );

    // Strip pendingPhotoDataUrl while retaining all other custom equipment metadata
    const exportedCustom = payload.data.customEquipment.find((c) => c.id === 'eq-custom-rings');
    expect(exportedCustom).toBeDefined();
    expect(exportedCustom?.pendingPhotoDataUrl).toBeUndefined();
    expect(exportedCustom?.photoPath).toBe('users/uid-1/customEquipment/eq-custom-rings.jpg');
    expect(exportedCustom?.photoUrl).toBe('https://example.com/rings.jpg');
    expect(exportedCustom?.title).toBe('Travel Gymnastic Rings');

    const rawJson = serializeBackupJson(payload);
    expect(rawJson).not.toContain('HUGE_INLINE_BLOB_SHOULD_BE_STRIPPED');

    // Wipe local state completely via resetDemoData before restoring
    useWorkoutStore.getState().resetDemoData();
    expect(useWorkoutStore.getState().plan.activeLocation).toBe('gym');
    expect(useWorkoutStore.getState().customEquipment).toHaveLength(0);

    const parsed = parseAndValidateBackup(rawJson);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    useWorkoutStore.getState().restoreBackup(parsed.payload);
    const restored = useWorkoutStore.getState();

    expect(restored.plan.activeLocation).toBe('hotel');
    expect(restored.plan.exerciseSlotOverrides?.['Upper Push']?.[String(slotIndex)]).toBe(
      'db_floor_press',
    );
    expect(restored.focusOverride).toBe('Upper Push');
    expect(restored.progressions['db_floor_press']?.recommendedWeightLb).toBe(65);
    expect(restored.activeWorkout.exercises[slotIndex].exerciseId).toBe('db_floor_press');
    expect(restored.activeWorkout.exercises[slotIndex].locationCapLb).toBe(50);
    expect(restored.history).toHaveLength(snapshotBefore.history.length);
    expect(restored.customEquipment.some((c) => c.id === 'eq-custom-rings')).toBe(true);
    expect(restored.dailyReadinessByDate['2026-12-31']).toBe(4);
  });

  it('rejects malformed JSON, wrong app identifier, and unsupported schemaVersion with clear messages', () => {
    const malformed = parseAndValidateBackup('{not valid json');
    expect(malformed.ok).toBe(false);
    if (!malformed.ok) {
      expect(malformed.error.toLowerCase()).toContain('valid json');
    }

    const wrongApp = parseAndValidateBackup(
      JSON.stringify({
        schemaVersion: 1,
        app: 'other-app',
        exportedAt: '2026-12-31T18:00:00.000Z',
        data: {},
      }),
    );
    expect(wrongApp.ok).toBe(false);
    if (!wrongApp.ok) {
      expect(wrongApp.error).toContain('Workout Wise');
    }

    const futureVersion = parseAndValidateBackup(
      JSON.stringify({
        schemaVersion: 2,
        app: 'workout-wise',
        exportedAt: '2026-12-31T18:00:00.000Z',
        data: {},
      }),
    );
    expect(futureVersion.ok).toBe(false);
    if (!futureVersion.ok) {
      expect(futureVersion.error).toContain('v2');
    }

    const missingData = parseAndValidateBackup(
      JSON.stringify({
        schemaVersion: 1,
        app: 'workout-wise',
        exportedAt: '2026-12-31T18:00:00.000Z',
      }),
    );
    expect(missingData.ok).toBe(false);
    if (!missingData.ok) {
      expect(missingData.error.toLowerCase()).toContain('data');
    }
  });

  it('rebuilds 168h recovery cleanly from restored completedWorkouts including 120h-168h rolling hard sets', () => {
    const now = new Date();
    const hoursAgoISO = (hours: number) =>
      new Date(now.getTime() - hours * 3_600_000).toISOString();

    const heavyRecentChest: CompletedWorkout = {
      id: 'wk-restore-acute',
      sourceWorkoutId: 'wk-restore-acute',
      title: 'Upper Push',
      completedAt: hoursAgoISO(6),
      dateISO: getLocalDateISO(now),
      durationMinutes: 55,
      totalVolumeLb: 9600,
      exerciseCount: 1,
      locationId: 'gym',
      averageEffort: 9,
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Flat Bench Press',
          trackingType: 'weight_reps',
          setsCompleted: 6,
          totalReps: 48,
          topWeightLb: 200,
          volumeLb: 9600,
          effortRating: 9,
        },
      ],
    };

    const window144hChest: CompletedWorkout = {
      id: 'wk-restore-144h',
      sourceWorkoutId: 'wk-restore-144h',
      title: 'Upper Push',
      completedAt: hoursAgoISO(144), // Inside 168h MRV window, outside 120h acute window
      dateISO: getLocalDateISO(new Date(now.getTime() - 144 * 3_600_000)),
      durationMinutes: 60,
      totalVolumeLb: 19200,
      exerciseCount: 1,
      locationId: 'gym',
      averageEffort: 8,
      exercises: [
        {
          exerciseId: 'barbell_bench_press',
          name: 'Barbell Flat Bench Press',
          trackingType: 'weight_reps',
          setsCompleted: 12,
          totalReps: 96,
          topWeightLb: 200,
          volumeLb: 19200,
          effortRating: 8,
        },
      ],
    };

    const base = useWorkoutStore.getState();
    const backup = exportBackupPayload(
      {
        plan: base.plan,
        locationInventory: base.locationInventory,
        customEquipment: [],
        progressions: {},
        activeWorkout: null, // Verify null activeWorkout generates a fresh session from recomputed recovery
        history: [heavyRecentChest, window144hChest],
      },
      now,
    );

    const parsed = parseAndValidateBackup(serializeBackupJson(backup));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // Clear history first so store starts completely rested
    useWorkoutStore.setState({ history: [] });
    const recomputed = useWorkoutStore.getState().restoreBackup(parsed.payload);

    // 6 recent hard sets + 12 hard sets from 144h ago = 18 hard sets (> 16 MRV threshold -> volume penalty applied)
    expect(recomputed.muscles.chest.hardSets7d).toBe(18);
    expect(recomputed.muscles.chest.volumePenaltyPct).toBeGreaterThan(0);
    expect(recomputed.muscles.chest.readinessPct).toBeLessThan(65);
    // Untrained quads remain fresh
    expect(recomputed.muscles.quads.readinessPct).toBeGreaterThan(85);
    // Fresh activeWorkout generated cleanly when backup activeWorkout was null
    expect(useWorkoutStore.getState().activeWorkout.exercises.length).toBeGreaterThan(0);
  });
});

