import {
  getLocationMaxWeightForCapability,
  resolveEffectiveEquipmentForLocation,
} from '@/data/equipmentCatalog';
import { EXERCISE_MAP, EXERCISES } from '@/data/exercises';
import { LOCATION_META } from '@/data/metadata';
import { evaluateExerciseProgression } from '@/engine/progressionRules';
import type {
  ActiveWorkout,
  CustomEquipmentItem,
  EquipmentId,
  ExerciseDefinition,
  ExerciseProgression,
  GoalId,
  LocationId,
  LocationInventoryAssignment,
  MovementPattern,
  PlannedSet,
  PlanSettings,
  RecoverySummary,
  SessionFocus,
  WorkoutExercise,
} from '@/models/types';
import { getLocalDateISO } from '@/utils/dateUtils';

export function createCollisionResistantWorkoutId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wk-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `wk-${Date.now().toString(36)}-${rand}`;
}

/**
 * Checks whether an exercise can be performed using the active location's equipment inventory.
 * Under `no_equipment`, only pure bodyweight exercises are allowed.
 */
export function isExerciseAllowedForEquipment(
  exercise: ExerciseDefinition,
  availableEquipment: EquipmentId[],
  isNoEquipmentLocation: boolean,
): boolean {
  const req = exercise.requiredEquipment;
  if (req.length === 0 || (req.length === 1 && req[0] === 'bodyweight')) {
    return true;
  }
  if (isNoEquipmentLocation) {
    return false;
  }
  return req.every((item) => availableEquipment.includes(item));
}

/**
 * Checks whether an exercise respects all user injuries/limitations.
 */
export function isExerciseSafeForLimitations(
  exercise: ExerciseDefinition,
  limitations: PlanSettings['limitations'],
): boolean {
  if (limitations.length === 0) return true;
  return !exercise.contraindications.some((c) => limitations.includes(c));
}

/**
 * Computes next-session progression based on the lifter's reported effort (0-10 scale)
 * and actual performance on the completed sets.
 */
export function computeProgressionFromEffort(
  exercise: ExerciseDefinition,
  completedSets: PlannedSet[],
  effortRating: number,
  recovery?: RecoverySummary,
  nowISO: string = new Date().toISOString(),
): ExerciseProgression {
  return evaluateExerciseProgression(
    exercise,
    completedSets,
    effortRating,
    recovery,
    nowISO,
  ).progression;
}

function getGoalPrescription(
  goal: GoalId,
  exercise: ExerciseDefinition,
  experience: PlanSettings['experience'],
): { sets: number; reps: number; restSec: number } {
  if (exercise.pattern === 'warmup') {
    if (exercise.id === 'jump_rope') {
      return { sets: experience === 'beginner' ? 3 : 4, reps: 60, restSec: 45 };
    }
    return exercise.trackingType === 'timed'
      ? { sets: 3, reps: 40, restSec: 40 }
      : { sets: 2, reps: 8, restSec: 45 };
  }

  if (exercise.trackingType === 'timed') {
    const baseSec = experience === 'beginner' ? 25 : experience === 'intermediate' ? 30 : 35;
    return { sets: 3, reps: baseSec, restSec: exercise.defaultRestSec };
  }

  const baseSets =
    experience === 'beginner'
      ? exercise.isCompound
        ? 3
        : 2
      : experience === 'intermediate'
        ? exercise.isCompound
          ? 4
          : 3
        : exercise.isCompound
          ? 4
          : 3;

  switch (goal) {
    case 'build_strength':
      return {
        sets: exercise.isCompound ? Math.min(5, baseSets + 1) : baseSets,
        reps: exercise.isCompound ? 5 : 8,
        restSec: exercise.isCompound ? 150 : 90,
      };
    case 'build_muscle':
      return {
        sets: baseSets,
        reps: exercise.isCompound ? 8 : 12,
        restSec: exercise.defaultRestSec,
      };
    case 'athletic_conditioning':
      return {
        sets: baseSets,
        reps: exercise.isCompound ? 10 : 14,
        restSec: Math.max(45, exercise.defaultRestSec - 30),
      };
    case 'maintain':
      return {
        sets: Math.max(2, baseSets - 1),
        reps: exercise.isCompound ? 8 : 10,
        restSec: exercise.defaultRestSec,
      };
  }
}

function getTargetExerciseCount(durationMinutes: number): number {
  if (durationMinutes <= 30) return 4;
  if (durationMinutes <= 45) return 5;
  if (durationMinutes <= 60) return 6;
  if (durationMinutes <= 75) return 7;
  return 8;
}

function getPatternBlueprints(focus: SessionFocus): MovementPattern[] {
  switch (focus) {
    case 'Upper Push':
      return [
        'warmup',
        'horizontal_push',
        'vertical_push',
        'horizontal_push',
        'isolation_push',
        'core',
        'isolation_push',
        'hinge',
      ];
    case 'Upper Pull':
      return [
        'warmup',
        'vertical_pull',
        'horizontal_pull',
        'isolation_pull',
        'horizontal_pull',
        'isolation_pull',
        'core',
        'hinge',
      ];
    case 'Lower Pull':
      return [
        'warmup',
        'hinge',
        'lunge',
        'hinge',
        'squat',
        'calves',
        'core',
        'isolation_pull',
      ];
    case 'Lower Push':
      return [
        'warmup',
        'squat',
        'lunge',
        'hinge',
        'calves',
        'core',
        'squat',
        'isolation_push',
      ];
    case 'Full Body':
    default:
      return [
        'warmup',
        'hinge',
        'horizontal_push',
        'vertical_pull',
        'squat',
        'vertical_push',
        'horizontal_pull',
        'core',
      ];
  }
}

export function scoreExerciseCandidate(
  exercise: ExerciseDefinition,
  recovery: RecoverySummary,
  availableEquipment: EquipmentId[],
  isNoEquipment: boolean,
  variationSeed: number,
): number {
  // Average primary muscle readiness
  const primaryReadiness =
    exercise.primaryMuscles.reduce((sum, m) => sum + (recovery.muscles[m]?.readinessPct ?? 80), 0) /
    Math.max(1, exercise.primaryMuscles.length);

  let score = primaryReadiness;

  // Prefer equipment-rich movements when equipment is available (so Gym feels like Gym, not pure bodyweight)
  const usesGear = exercise.requiredEquipment.some((eq) => eq !== 'bodyweight');
  if (!isNoEquipment && usesGear) {
    score += 18;
    // Slight preference for barbell/dumbbells compounds at Gym
    if (
      exercise.requiredEquipment.includes('barbell') &&
      availableEquipment.includes('barbell')
    ) {
      score += 6;
    }
  }

  if (exercise.isCompound) {
    score += 8;
  }

  // Deterministic gentle variation when user taps "Regenerate"
  if (variationSeed > 0) {
    const hash = exercise.id
      .split('')
      .reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + variationSeed), 0);
    score += (hash % 19) - 9;
  }

  return score;
}

export interface BuildWorkoutExerciseOptions {
  exercise: ExerciseDefinition;
  plan: PlanSettings;
  progressions: Record<string, ExerciseProgression>;
  locationId: LocationId;
  locationInventory?: LocationInventoryAssignment[];
  recovery?: RecoverySummary;
  plannedSetsOverride?: number;
  instanceId: string;
}

/**
 * Builds a single WorkoutExercise seeded from saved progressions, plan goal/experience,
 * and active location weight caps (`locationCapLb`). Shared by workout generation and
 * in-place exercise replacement.
 */
export function buildWorkoutExercise({
  exercise,
  plan,
  progressions,
  locationId,
  locationInventory,
  recovery,
  plannedSetsOverride,
  instanceId,
}: BuildWorkoutExerciseOptions): WorkoutExercise {
  const isNoEquipment = locationId === 'no_equipment';
  const base = getGoalPrescription(plan.goal, exercise, plan.experience);
  const prev = progressions[exercise.id];

  let targetWeightLb =
    exercise.trackingType === 'weight_reps'
      ? (prev?.recommendedWeightLb ?? exercise.defaultWeightLb[plan.experience])
      : 0;

  let locationCapNote: string | undefined;
  let appliedLocationCapLb: number | undefined;
  if (exercise.trackingType === 'weight_reps' && locationInventory && !isNoEquipment) {
    let minCapLb: number | null = null;
    for (const eq of exercise.requiredEquipment) {
      if (eq === 'bodyweight') continue;
      const maxAtLoc = getLocationMaxWeightForCapability(
        locationId,
        eq,
        locationInventory,
      );
      if (maxAtLoc !== null) {
        minCapLb = minCapLb === null ? maxAtLoc : Math.min(minCapLb, maxAtLoc);
      }
    }
    if (minCapLb !== null && targetWeightLb > minCapLb) {
      targetWeightLb = minCapLb;
      appliedLocationCapLb = minCapLb;
      locationCapNote = `Capped to ${minCapLb} lb based on ${LOCATION_META[locationId].label} inventory.`;
    }
  }

  const targetReps = prev?.recommendedReps ?? base.reps;

  let plannedSets: number;
  if (typeof plannedSetsOverride === 'number' && plannedSetsOverride >= 1) {
    plannedSets = Math.round(plannedSetsOverride);
  } else {
    // Slight volume reduction if primary muscle is still recovering (<52%)
    const minPrimaryReadiness = recovery
      ? Math.min(...exercise.primaryMuscles.map((m) => recovery.muscles[m]?.readinessPct ?? 90))
      : 90;
    plannedSets = minPrimaryReadiness < 52 && base.sets > 2 ? base.sets - 1 : base.sets;
  }

  const sets: PlannedSet[] = Array.from({ length: plannedSets }, (_, i) => ({
    setNumber: i + 1,
    targetReps,
    targetWeightLb,
    actualReps: targetReps,
    actualWeightLb: targetWeightLb,
    completed: false,
  }));

  const adaptationNote = [locationCapNote, prev?.lastNote].filter(Boolean).join(' ') || undefined;

  return {
    instanceId,
    exerciseId: exercise.id,
    name: exercise.name,
    visual: exercise.visual,
    trackingType: exercise.trackingType,
    plannedSets,
    targetReps,
    targetWeightLb,
    restSec: base.restSec,
    sets,
    effortRating: null,
    adaptationNote,
    ...(appliedLocationCapLb !== undefined ? { locationCapLb: appliedLocationCapLb } : {}),
  };
}

export interface GenerateWorkoutOptions {
  plan: PlanSettings;
  recovery: RecoverySummary;
  progressions: Record<string, ExerciseProgression>;
  locationInventory?: LocationInventoryAssignment[];
  customEquipment?: CustomEquipmentItem[];
  overrideFocus?: SessionFocus;
  variationSeed?: number;
  now?: Date;
}

export function generateAdaptiveWorkout({
  plan,
  recovery,
  progressions,
  locationInventory,
  customEquipment = [],
  overrideFocus,
  variationSeed = 0,
  now = new Date(),
}: GenerateWorkoutOptions): ActiveWorkout {
  const isNoEquipment = plan.activeLocation === 'no_equipment';
  const availableEquipment = locationInventory
    ? resolveEffectiveEquipmentForLocation(
        plan.activeLocation,
        locationInventory,
        customEquipment,
        plan.locationEquipment,
      )
    : (plan.locationEquipment[plan.activeLocation] ?? []);
  const targetCount = getTargetExerciseCount(plan.durationMinutes);

  const focus: SessionFocus =
    overrideFocus ??
    (plan.workoutFormat === 'full_body' && recovery.overallScore >= 68
      ? 'Full Body'
      : recovery.recommendedFocus);

  const eligible = EXERCISES.filter(
    (ex) =>
      isExerciseAllowedForEquipment(ex, availableEquipment, isNoEquipment) &&
      isExerciseSafeForLimitations(ex, plan.limitations),
  );

  // Fallback to equipment-safe pool if limitations excluded everything
  const pool =
    eligible.length >= 3
      ? eligible
      : EXERCISES.filter((ex) =>
          isExerciseAllowedForEquipment(ex, availableEquipment, isNoEquipment),
        );

  const compareExerciseCandidates = (a: ExerciseDefinition, b: ExerciseDefinition): number => {
    const scoreDiff =
      scoreExerciseCandidate(b, recovery, availableEquipment, isNoEquipment, variationSeed) -
      scoreExerciseCandidate(a, recovery, availableEquipment, isNoEquipment, variationSeed);
    if (scoreDiff !== 0) return scoreDiff;
    return a.id.localeCompare(b.id);
  };

  const blueprint = getPatternBlueprints(focus);
  const chosen: ExerciseDefinition[] = [];
  const chosenIds = new Set<string>();

  for (const pattern of blueprint) {
    if (chosen.length >= targetCount) break;
    const candidates = pool
      .filter((ex) => ex.pattern === pattern && !chosenIds.has(ex.id))
      .sort(compareExerciseCandidates);

    if (candidates.length > 0) {
      chosen.push(candidates[0]);
      chosenIds.add(candidates[0].id);
    }
  }

  // Fill remaining slots with highest-readiness remaining exercises
  if (chosen.length < targetCount) {
    const remaining = pool
      .filter((ex) => !chosenIds.has(ex.id) && ex.pattern !== 'warmup')
      .sort(compareExerciseCandidates);

    for (const ex of remaining) {
      if (chosen.length >= targetCount) break;
      chosen.push(ex);
      chosenIds.add(ex.id);
    }
  }

  // Apply persisted Plan lineup slot overrides for this focus when compatible with active location equipment
  const focusOverrides = plan.exerciseSlotOverrides?.[focus];
  if (focusOverrides) {
    const overrideEntries = Object.entries(focusOverrides)
      .map(([slotKey, exId]) => ({ slotIdx: Number(slotKey), exId }))
      .filter(
        ({ slotIdx, exId }) =>
          Number.isInteger(slotIdx) &&
          slotIdx >= 0 &&
          slotIdx < chosen.length &&
          typeof exId === 'string',
      )
      .sort((a, b) => a.slotIdx - b.slotIdx);

    for (const { slotIdx, exId } of overrideEntries) {
      const overrideDef = EXERCISE_MAP[exId];
      if (!overrideDef) continue;
      if (!isExerciseAllowedForEquipment(overrideDef, availableEquipment, isNoEquipment)) {
        continue;
      }

      const existingIdx = chosen.findIndex((ex) => ex.id === overrideDef.id);
      if (existingIdx === slotIdx) continue;
      if (existingIdx !== -1) {
        // Swap slots cleanly so no duplicate exercise appears in the generated session
        const displaced = chosen[slotIdx];
        chosen[slotIdx] = overrideDef;
        chosen[existingIdx] = displaced;
      } else {
        chosen[slotIdx] = overrideDef;
      }
    }
  }

  const nowMs = now.getTime();
  const workoutExercises: WorkoutExercise[] = chosen.map((ex, idx) =>
    buildWorkoutExercise({
      exercise: ex,
      plan,
      progressions,
      locationId: plan.activeLocation,
      locationInventory,
      recovery,
      instanceId: `${ex.id}-${idx}-${nowMs}`,
    }),
  );

  const locLabel = LOCATION_META[plan.activeLocation].label;
  const adaptedCount = workoutExercises.filter((e) => Boolean(e.adaptationNote)).length;

  let adaptationReason = recovery.recommendedReason;
  if (isNoEquipment) {
    adaptationReason = 'Built exclusively from bodyweight & calisthenics movements for your recovery state.';
  } else if (plan.limitations.length > 0) {
    adaptationReason = `Tailored for ${locLabel} equipment while protecting your noted limitations.`;
  } else if (focus === 'Full Body' && recovery.fatiguedMuscles.length > 0) {
    adaptationReason = `Full-body balance prioritizing fresh muscles while giving ${recovery.fatiguedMuscles[0].label.toLowerCase()} extra recovery.`;
  } else if (adaptedCount > 0) {
    adaptationReason = `Targets adjusted on ${adaptedCount} movement${adaptedCount > 1 ? 's' : ''} from your recent effort ratings.`;
  }

  const nowISO = now.toISOString();
  return {
    id: createCollisionResistantWorkoutId(),
    title: focus,
    dateISO: getLocalDateISO(now),
    locationId: plan.activeLocation,
    estimatedMinutes: plan.durationMinutes,
    coachSummary: 'Generated for your goals and adapts to your progress.',
    adaptationReason,
    startedAt: null,
    updatedAt: nowISO,
    exercises: workoutExercises,
  };
}
