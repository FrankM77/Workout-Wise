import type {
  ActiveWorkout,
  CompletedSetRecord,
  CompletedWorkout,
  CompletedWorkoutExercise,
  CustomEquipmentItem,
  ExerciseProgression,
  LocationInventoryAssignment,
  PlanSettings,
  RecoverySnapshot,
  RecoverySummary,
} from '@/models/types';
import { getLocalDateISO } from '@/utils/dateUtils';

/**
 * Recursively strips `undefined` keys so Firestore never rejects documents.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        result[key] = stripUndefined(val);
      }
    }
    return result as T;
  }
  return value;
}

/**
 * Normalizes Firestore Timestamp-like objects, Date instances, or ISO strings into a canonical UTC ISO string.
 * Rejects malformed strings or invalid Dates by returning `fallbackISO` instead of propagating NaN/RangeError.
 */
export function normalizeTimestampISO(value: unknown, fallbackISO: string = new Date().toISOString()): string {
  if (typeof value === 'string' && value.length > 0) {
    const parsedMs = new Date(value).getTime();
    if (Number.isFinite(parsedMs)) {
      return new Date(parsedMs).toISOString();
    }
    return fallbackISO;
  }
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  if (
    value !== null &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    const dateVal = (value as { toDate: () => Date }).toDate();
    if (dateVal instanceof Date && Number.isFinite(dateVal.getTime())) {
      return dateVal.toISOString();
    }
    return fallbackISO;
  }
  return fallbackISO;
}

/**
 * Reconciliation guard: returns true only when a remote snapshot is at least as new as
 * the local record AND there are no unsynced local writes waiting to flush.
 */
export function shouldAcceptRemoteUpdate(params: {
  localUpdatedAt?: string;
  remoteUpdatedAt?: string;
  hasPendingLocalWrites: boolean;
}): boolean {
  if (params.hasPendingLocalWrites) return false;
  if (!params.localUpdatedAt) return true;
  if (!params.remoteUpdatedAt) return false;

  const localMs = new Date(params.localUpdatedAt).getTime();
  const remoteMs = new Date(params.remoteUpdatedAt).getTime();
  if (Number.isNaN(localMs)) return true;
  if (Number.isNaN(remoteMs)) return false;

  return remoteMs >= localMs;
}

export function planToFirestore(plan: PlanSettings): Record<string, unknown> {
  return stripUndefined({
    ...plan,
    updatedAt: plan.updatedAt ?? new Date().toISOString(),
  });
}

export function planFromFirestore(data: Record<string, unknown>): PlanSettings {
  return {
    goal: data.goal as PlanSettings['goal'],
    limitations: Array.isArray(data.limitations) ? (data.limitations as PlanSettings['limitations']) : [],
    trainingFrequency: Number(data.trainingFrequency) || 3,
    durationMinutes: Number(data.durationMinutes) || 60,
    experience: (data.experience as PlanSettings['experience']) ?? 'advanced',
    workoutFormat: (data.workoutFormat as PlanSettings['workoutFormat']) ?? 'full_body',
    activeLocation: (data.activeLocation as PlanSettings['activeLocation']) ?? 'gym',
    locationEquipment: (data.locationEquipment as PlanSettings['locationEquipment']) ?? {
      gym: [],
      hotel: [],
      home: [],
      no_equipment: ['bodyweight'],
    },
    customEquipmentByLocation: (data.customEquipmentByLocation as PlanSettings['customEquipmentByLocation']) ?? {
      gym: [],
      hotel: [],
      home: [],
      no_equipment: [],
    },
    ...(data.exerciseSlotOverrides && typeof data.exerciseSlotOverrides === 'object'
      ? {
          exerciseSlotOverrides:
            data.exerciseSlotOverrides as PlanSettings['exerciseSlotOverrides'],
        }
      : {}),
    updatedAt: normalizeTimestampISO(data.updatedAt),
  };
}

export function activeWorkoutToFirestore(workout: ActiveWorkout): Record<string, unknown> {
  return stripUndefined({
    ...workout,
    updatedAt: workout.updatedAt ?? new Date().toISOString(),
  });
}

export function activeWorkoutFromFirestore(data: Record<string, unknown>): ActiveWorkout {
  return {
    id: String(data.id),
    title: data.title as ActiveWorkout['title'],
    dateISO: typeof data.dateISO === 'string' ? data.dateISO : getLocalDateISO(),
    locationId: (data.locationId as ActiveWorkout['locationId']) ?? 'gym',
    estimatedMinutes: Number(data.estimatedMinutes) || 60,
    coachSummary: String(data.coachSummary ?? ''),
    adaptationReason: String(data.adaptationReason ?? ''),
    startedAt: data.startedAt ? normalizeTimestampISO(data.startedAt) : null,
    updatedAt: normalizeTimestampISO(data.updatedAt),
    exercises: Array.isArray(data.exercises) ? (data.exercises as ActiveWorkout['exercises']) : [],
  };
}

export function completedWorkoutToFirestore(workout: CompletedWorkout): Record<string, unknown> {
  const sanitizedExercises: CompletedWorkoutExercise[] = workout.exercises
    .filter((ex) => ex.setsCompleted > 0)
    .map((ex) => ({
      exerciseId: ex.exerciseId,
      name: ex.name,
      trackingType: ex.trackingType,
      setsCompleted: ex.setsCompleted,
      totalReps: ex.totalReps,
      topWeightLb: ex.topWeightLb,
      volumeLb: ex.volumeLb,
      effortRating: ex.effortRating ?? null,
      ...(ex.completedSets ? { completedSets: ex.completedSets } : {}),
    }));

  return stripUndefined({
    id: workout.id,
    sourceWorkoutId: workout.sourceWorkoutId ?? workout.id,
    title: workout.title,
    completedAt: normalizeTimestampISO(workout.completedAt),
    dateISO: workout.dateISO,
    durationMinutes: workout.durationMinutes,
    totalVolumeLb: workout.totalVolumeLb,
    exerciseCount: sanitizedExercises.length,
    locationId: workout.locationId,
    averageEffort: workout.averageEffort ?? null,
    exercises: sanitizedExercises,
  });
}

export function completedWorkoutFromFirestore(
  docId: string,
  data: Record<string, unknown>,
): CompletedWorkout {
  const exercisesRaw = Array.isArray(data.exercises)
    ? (data.exercises as Array<Record<string, unknown>>)
    : [];

  const exercises: CompletedWorkoutExercise[] = exercisesRaw.map((ex) => ({
    exerciseId: String(ex.exerciseId),
    name: String(ex.name),
    trackingType: (ex.trackingType as CompletedWorkoutExercise['trackingType']) ?? 'weight_reps',
    setsCompleted: Number(ex.setsCompleted) || 0,
    totalReps: Number(ex.totalReps) || 0,
    topWeightLb: Number(ex.topWeightLb) || 0,
    volumeLb: Number(ex.volumeLb) || 0,
    effortRating: typeof ex.effortRating === 'number' ? ex.effortRating : null,
    completedSets: Array.isArray(ex.completedSets)
      ? (ex.completedSets as CompletedSetRecord[])
      : undefined,
  }));

  const completedAt = normalizeTimestampISO(data.completedAt, '');
  const completedMs = completedAt ? new Date(completedAt).getTime() : Number.NaN;
  return {
    id: typeof data.id === 'string' ? data.id : docId,
    sourceWorkoutId: typeof data.sourceWorkoutId === 'string' ? data.sourceWorkoutId : docId,
    title: data.title as CompletedWorkout['title'],
    completedAt,
    dateISO:
      typeof data.dateISO === 'string'
        ? data.dateISO
        : Number.isFinite(completedMs)
          ? getLocalDateISO(new Date(completedMs))
          : getLocalDateISO(),
    durationMinutes: Number(data.durationMinutes) || 0,
    totalVolumeLb: Number(data.totalVolumeLb) || 0,
    exerciseCount: Number(data.exerciseCount) || exercises.length,
    locationId: (data.locationId as CompletedWorkout['locationId']) ?? 'gym',
    averageEffort: typeof data.averageEffort === 'number' ? data.averageEffort : null,
    exercises,
  };
}

export function buildDerivedRecoverySnapshot(
  summary: RecoverySummary,
  lastAppliedWorkoutId: string | null,
  computedAt: string = new Date().toISOString(),
): RecoverySnapshot {
  const muscles = {} as RecoverySnapshot['muscles'];
  for (const [key, item] of Object.entries(summary.muscles)) {
    muscles[key as keyof RecoverySnapshot['muscles']] = {
      readinessPct: item.readinessPct,
      tier: item.tier,
      statusLabel: item.statusLabel,
    };
  }
  return {
    derived: true,
    rebuildableFromHistory: true,
    lastAppliedWorkoutId,
    computedAt,
    overallScore: summary.overallScore,
    recommendedFocus: summary.recommendedFocus,
    muscles,
  };
}

export function customEquipmentToFirestore(
  item: CustomEquipmentItem,
  ownerUid: string,
): Record<string, unknown> {
  // Never store local-only data URLs or raw base64 blobs inside Firestore documents
  const safePhotoUrl =
    item.photoUrl && !item.photoUrl.startsWith('data:') ? item.photoUrl : undefined;
  const { pendingPhotoDataUrl: _ignored, ...rest } = item;
  void _ignored;

  return stripUndefined({
    ...rest,
    photoUrl: safePhotoUrl,
    ownerUid,
    createdAt: normalizeTimestampISO(item.createdAt),
    updatedAt: normalizeTimestampISO(item.updatedAt),
  });
}

export function customEquipmentFromFirestore(
  docId: string,
  data: Record<string, unknown>,
): CustomEquipmentItem {
  return {
    id: typeof data.id === 'string' ? data.id : docId,
    ownerUid: typeof data.ownerUid === 'string' ? data.ownerUid : undefined,
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    category: (data.category as CustomEquipmentItem['category']) ?? 'other',
    capabilityTag: (data.capabilityTag as CustomEquipmentItem['capabilityTag']) ?? 'unmapped',
    specs: typeof data.specs === 'string' ? data.specs : undefined,
    photoPath: typeof data.photoPath === 'string' ? data.photoPath : undefined,
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : undefined,
    createdAt: normalizeTimestampISO(data.createdAt),
    updatedAt: normalizeTimestampISO(data.updatedAt),
  };
}

export function inventoryAssignmentToFirestore(
  assignment: LocationInventoryAssignment,
): Record<string, unknown> {
  return stripUndefined({
    ...assignment,
    assignedAt: normalizeTimestampISO(assignment.assignedAt),
    updatedAt: normalizeTimestampISO(assignment.updatedAt),
  });
}

export function inventoryAssignmentFromFirestore(
  docId: string,
  data: Record<string, unknown>,
): LocationInventoryAssignment {
  return {
    id: typeof data.id === 'string' ? data.id : docId,
    locationId: data.locationId as LocationInventoryAssignment['locationId'],
    equipmentType: (data.equipmentType as LocationInventoryAssignment['equipmentType']) ?? 'standard',
    equipmentId: String(data.equipmentId ?? ''),
    configNote: typeof data.configNote === 'string' ? data.configNote : undefined,
    resistanceConfig:
      data.resistanceConfig && typeof data.resistanceConfig === 'object'
        ? (data.resistanceConfig as LocationInventoryAssignment['resistanceConfig'])
        : undefined,
    assignedAt: normalizeTimestampISO(data.assignedAt),
    updatedAt: normalizeTimestampISO(data.updatedAt),
  };
}

export function progressionsToFirestore(
  progressions: Record<string, ExerciseProgression>,
): Record<string, unknown> {
  return stripUndefined({
    items: progressions,
    updatedAt: new Date().toISOString(),
  });
}

export function progressionsFromFirestore(
  data: Record<string, unknown>,
): Record<string, ExerciseProgression> {
  if (data.items && typeof data.items === 'object') {
    return data.items as Record<string, ExerciseProgression>;
  }
  return {};
}
