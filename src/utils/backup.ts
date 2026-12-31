import { normalizeTimestampISO } from '@/mappers/firestoreMappers';
import type {
  ActiveWorkout,
  CompletedWorkout,
  CustomEquipmentItem,
  DailyReadinessRating,
  ExerciseProgression,
  LocationId,
  LocationInventoryAssignment,
  PlanSettings,
  SessionFocus,
} from '@/models/types';
import { getLocalDateISO } from '@/utils/dateUtils';

export const BACKUP_SCHEMA_VERSION = 1 as const;
export const BACKUP_APP_ID = 'workout-wise' as const;

const VALID_LOCATIONS = new Set<LocationId>(['gym', 'hotel', 'home', 'no_equipment']);
const VALID_FOCUSES = new Set<SessionFocus>([
  'Upper Push',
  'Lower Pull',
  'Upper Pull',
  'Lower Push',
  'Full Body',
]);
const VALID_GOALS = new Set<PlanSettings['goal']>([
  'build_muscle',
  'build_strength',
  'athletic_conditioning',
  'maintain',
]);
const VALID_EXPERIENCES = new Set<PlanSettings['experience']>([
  'beginner',
  'intermediate',
  'advanced',
]);
const VALID_FORMATS = new Set<PlanSettings['workoutFormat']>([
  'full_body',
  'upper_lower',
  'push_pull_legs',
  'auto',
]);

export interface WorkoutWiseBackupData {
  plan: PlanSettings;
  equipmentInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout | null;
  completedWorkouts: CompletedWorkout[];
  dailyReadinessByDate?: Record<string, DailyReadinessRating>;
  focusOverride?: SessionFocus | null;
}

export interface WorkoutWiseBackupV1 {
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  app: typeof BACKUP_APP_ID;
  exportedAt: string;
  data: WorkoutWiseBackupData;
}

export interface ExportableBackupState {
  plan: PlanSettings;
  locationInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout | null;
  history: CompletedWorkout[];
  dailyReadinessByDate?: Record<string, DailyReadinessRating>;
  focusOverride?: SessionFocus | null;
}

export type BackupParseResult =
  | { ok: true; payload: WorkoutWiseBackupV1 }
  | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stripCustomEquipmentBlobs(items: CustomEquipmentItem[]): CustomEquipmentItem[] {
  return items.map((item) => {
    const { pendingPhotoDataUrl: _ignored, ...rest } = item;
    void _ignored;
    return rest;
  });
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Pure serializer producing a versioned, portable JSON backup payload.
 * Strips inline `pendingPhotoDataUrl` blobs so backup files stay compact.
 */
export function exportBackupPayload(
  state: ExportableBackupState,
  now: Date = new Date(),
): WorkoutWiseBackupV1 {
  const sanitizedCustom = stripCustomEquipmentBlobs(state.customEquipment);

  return {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: BACKUP_APP_ID,
    exportedAt: now.toISOString(),
    data: cloneJson({
      plan: state.plan,
      equipmentInventory: state.locationInventory,
      customEquipment: sanitizedCustom,
      progressions: state.progressions,
      activeWorkout: state.activeWorkout,
      completedWorkouts: state.history,
      ...(state.dailyReadinessByDate && Object.keys(state.dailyReadinessByDate).length > 0
        ? { dailyReadinessByDate: state.dailyReadinessByDate }
        : {}),
      ...(state.focusOverride !== undefined ? { focusOverride: state.focusOverride } : {}),
    }),
  };
}

export function serializeBackupJson(payload: WorkoutWiseBackupV1): string {
  return JSON.stringify(payload, null, 2);
}

export function getBackupFilename(now: Date = new Date()): string {
  return `workout-wise-backup-${getLocalDateISO(now)}.json`;
}

/**
 * Validates raw JSON text against the Workout Wise v1 backup schema.
 * Returns either a sanitized, strongly-typed payload or a clear user-facing error message.
 */
export function parseAndValidateBackup(rawJson: string): BackupParseResult {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return { ok: false, error: 'Backup file is empty.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: "This file isn't valid JSON. Please choose an unmodified Workout Wise backup file.",
    };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Invalid backup format: expected a JSON object.' };
  }

  if (parsed.app !== BACKUP_APP_ID) {
    return {
      ok: false,
      error: 'This JSON file is not a Workout Wise backup (missing app identifier).',
    };
  }

  if (typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion)) {
    return { ok: false, error: 'Backup file is missing a valid schema version.' };
  }

  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version (v${parsed.schemaVersion}). This app supports v${BACKUP_SCHEMA_VERSION}.`,
    };
  }

  if (typeof parsed.exportedAt !== 'string' || !Number.isFinite(new Date(parsed.exportedAt).getTime())) {
    return { ok: false, error: 'Backup file has a missing or invalid export timestamp.' };
  }
  const normalizedExportedAt = new Date(parsed.exportedAt).toISOString();

  if (!isPlainObject(parsed.data)) {
    return { ok: false, error: 'Backup file is missing its required data section.' };
  }

  const data = parsed.data;

  // Validate plan
  if (!isPlainObject(data.plan)) {
    return { ok: false, error: 'Backup file is missing valid Plan settings.' };
  }
  const rawPlan = data.plan;
  if (
    !VALID_GOALS.has(rawPlan.goal as PlanSettings['goal']) ||
    !VALID_EXPERIENCES.has(rawPlan.experience as PlanSettings['experience']) ||
    !VALID_FORMATS.has(rawPlan.workoutFormat as PlanSettings['workoutFormat']) ||
    !VALID_LOCATIONS.has(rawPlan.activeLocation as LocationId) ||
    !Array.isArray(rawPlan.limitations) ||
    !isPlainObject(rawPlan.locationEquipment)
  ) {
    return {
      ok: false,
      error: 'Backup Plan settings are incomplete or corrupted.',
    };
  }

  // Validate equipmentInventory
  if (!Array.isArray(data.equipmentInventory)) {
    return { ok: false, error: 'Backup file is missing a valid equipment inventory list.' };
  }
  for (const item of data.equipmentInventory) {
    if (
      !isPlainObject(item) ||
      typeof item.id !== 'string' ||
      typeof item.locationId !== 'string' ||
      typeof item.equipmentType !== 'string' ||
      typeof item.equipmentId !== 'string'
    ) {
      return { ok: false, error: 'Backup equipment inventory contains an invalid entry.' };
    }
  }

  // Validate customEquipment (array; strip any residual inline photo blobs defensively)
  if (data.customEquipment !== undefined && !Array.isArray(data.customEquipment)) {
    return { ok: false, error: 'Backup custom equipment list is invalid.' };
  }
  const rawCustomEquipment = (data.customEquipment ?? []) as unknown[];
  for (const item of rawCustomEquipment) {
    if (!isPlainObject(item) || typeof item.id !== 'string' || typeof item.title !== 'string') {
      return { ok: false, error: 'Backup custom equipment contains an invalid item.' };
    }
  }
  const cleanCustomEquipment = stripCustomEquipmentBlobs(
    rawCustomEquipment as CustomEquipmentItem[],
  );

  // Validate progressions
  if (!isPlainObject(data.progressions)) {
    return { ok: false, error: 'Backup file is missing a valid progressions map.' };
  }

  // Validate activeWorkout (nullable)
  if (data.activeWorkout !== null && data.activeWorkout !== undefined) {
    if (
      !isPlainObject(data.activeWorkout) ||
      typeof data.activeWorkout.id !== 'string' ||
      typeof data.activeWorkout.title !== 'string' ||
      !VALID_LOCATIONS.has(data.activeWorkout.locationId as LocationId) ||
      !Array.isArray(data.activeWorkout.exercises)
    ) {
      return { ok: false, error: 'Backup active workout entry is malformed.' };
    }
  }

  // Validate completedWorkouts
  if (!Array.isArray(data.completedWorkouts)) {
    return { ok: false, error: 'Backup file is missing a valid completed workouts list.' };
  }
  const normalizedCompleted: CompletedWorkout[] = [];
  for (const rawWorkout of data.completedWorkouts) {
    if (
      !isPlainObject(rawWorkout) ||
      typeof rawWorkout.id !== 'string' ||
      typeof rawWorkout.title !== 'string' ||
      !Array.isArray(rawWorkout.exercises)
    ) {
      return { ok: false, error: 'Backup completed workouts list contains a malformed session.' };
    }
    const completedAt = normalizeTimestampISO(rawWorkout.completedAt, '');
    normalizedCompleted.push({
      ...(rawWorkout as unknown as CompletedWorkout),
      completedAt,
      dateISO:
        typeof rawWorkout.dateISO === 'string' && rawWorkout.dateISO.length >= 10
          ? rawWorkout.dateISO
          : completedAt
            ? getLocalDateISO(new Date(completedAt))
            : getLocalDateISO(),
    });
  }

  // Sanitize optional dailyReadinessByDate
  let dailyReadinessByDate: Record<string, DailyReadinessRating> | undefined;
  if (isPlainObject(data.dailyReadinessByDate)) {
    const cleanRatings: Record<string, DailyReadinessRating> = {};
    for (const [dateKey, val] of Object.entries(data.dailyReadinessByDate)) {
      if (val === 1 || val === 2 || val === 3 || val === 4 || val === 5) {
        cleanRatings[dateKey] = val;
      }
    }
    if (Object.keys(cleanRatings).length > 0) {
      dailyReadinessByDate = cleanRatings;
    }
  }

  // Sanitize optional focusOverride
  let focusOverride: SessionFocus | null | undefined;
  if (data.focusOverride === null) {
    focusOverride = null;
  } else if (typeof data.focusOverride === 'string' && VALID_FOCUSES.has(data.focusOverride as SessionFocus)) {
    focusOverride = data.focusOverride as SessionFocus;
  }

  const normalizedPlan: PlanSettings = {
    goal: rawPlan.goal as PlanSettings['goal'],
    limitations: rawPlan.limitations as PlanSettings['limitations'],
    trainingFrequency: Number(rawPlan.trainingFrequency) || 3,
    durationMinutes: Number(rawPlan.durationMinutes) || 60,
    experience: rawPlan.experience as PlanSettings['experience'],
    workoutFormat: rawPlan.workoutFormat as PlanSettings['workoutFormat'],
    activeLocation: rawPlan.activeLocation as LocationId,
    locationEquipment: rawPlan.locationEquipment as PlanSettings['locationEquipment'],
    customEquipmentByLocation: isPlainObject(rawPlan.customEquipmentByLocation)
      ? (rawPlan.customEquipmentByLocation as PlanSettings['customEquipmentByLocation'])
      : { gym: [], hotel: [], home: [], no_equipment: [] },
    ...(isPlainObject(rawPlan.exerciseSlotOverrides)
      ? {
          exerciseSlotOverrides:
            rawPlan.exerciseSlotOverrides as PlanSettings['exerciseSlotOverrides'],
        }
      : {}),
    updatedAt: normalizeTimestampISO(rawPlan.updatedAt, normalizedExportedAt),
  };

  return {
    ok: true,
    payload: {
      schemaVersion: BACKUP_SCHEMA_VERSION,
      app: BACKUP_APP_ID,
      exportedAt: normalizedExportedAt,
      data: {
        plan: normalizedPlan,
        equipmentInventory: cloneJson(
          data.equipmentInventory as LocationInventoryAssignment[],
        ),
        customEquipment: cloneJson(cleanCustomEquipment),
        progressions: cloneJson(data.progressions as Record<string, ExerciseProgression>),
        activeWorkout: data.activeWorkout
          ? cloneJson(data.activeWorkout as unknown as ActiveWorkout)
          : null,
        completedWorkouts: cloneJson(normalizedCompleted),
        ...(dailyReadinessByDate ? { dailyReadinessByDate } : {}),
        ...(focusOverride !== undefined ? { focusOverride } : {}),
      },
    },
  };
}
