export type MainTab = 'workout' | 'recovery' | 'history';

export type LocationId = 'gym' | 'hotel' | 'home' | 'no_equipment';

export type EquipmentId =
  | 'barbell'
  | 'dumbbells'
  | 'cable'
  | 'bench'
  | 'squat_rack'
  | 'pullup_bar'
  | 'kettlebells'
  | 'bands'
  | 'machines'
  | 'jump_rope'
  | 'bodyweight';

export type EquipmentCategoryId =
  | 'small_weights'
  | 'bars_plates'
  | 'benches_racks'
  | 'cable_machines'
  | 'resistance_bands'
  | 'balls_accessories'
  | 'plated_machines'
  | 'weight_machines'
  | 'rope_suspension'
  | 'other';

export type ResistanceKind = 'weights_lb' | 'plates_lb' | 'band_levels';

export type BandResistanceLevel =
  | 'extra_light'
  | 'light'
  | 'medium'
  | 'heavy'
  | 'extra_heavy';

export interface LocationResistanceConfig {
  kind: ResistanceKind;
  weightsLb?: number[];
  minWeightLb?: number;
  maxWeightLb?: number;
  incrementLb?: number;
  bandLevels?: BandResistanceLevel[];
}

export interface StandardEquipmentItem {
  id: string;
  label: string;
  category: EquipmentCategoryId;
  /** Stable capability matched by the workout generator ('unmapped' never auto-qualifies). */
  capability: EquipmentId | 'unmapped';
  description?: string;
  resistanceKind?: ResistanceKind;
  defaultSpec?: string;
}

export interface CustomEquipmentItem {
  id: string;
  ownerUid?: string;
  title: string;
  description: string;
  category: EquipmentCategoryId;
  /**
   * Stable equipment capability matched by the workout generator.
   * 'unmapped' items never silently satisfy exercises requiring specific gear.
   */
  capabilityTag: EquipmentId | 'unmapped';
  specs?: string;
  photoPath?: string;
  photoUrl?: string;
  /** Local-only compressed preview queued for deferred Firebase Storage upload when back online. Never written to Firestore. */
  pendingPhotoDataUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocationInventoryAssignment {
  id: string;
  locationId: Exclude<LocationId, 'no_equipment'>;
  equipmentType: 'standard' | 'custom';
  equipmentId: string;
  /** Independent per-location configuration summary (e.g. "5–50 lb" at Home vs "5–120 lb" at Gym). */
  configNote?: string;
  /** Structured location-specific weight, plate, or band resistance options. */
  resistanceConfig?: LocationResistanceConfig;
  assignedAt: string;
  updatedAt: string;
}

export type GoalId =
  | 'build_muscle'
  | 'build_strength'
  | 'athletic_conditioning'
  | 'maintain';

export type LimitationId =
  | 'lower_back'
  | 'shoulders'
  | 'knees'
  | 'wrists'
  | 'elbows'
  | 'hips';

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

export type WorkoutFormat = 'full_body' | 'upper_lower' | 'push_pull_legs' | 'auto';

export type MuscleGroupId =
  | 'chest'
  | 'front_delts'
  | 'rear_delts'
  | 'upper_back'
  | 'lats'
  | 'biceps'
  | 'triceps'
  | 'forearms'
  | 'core'
  | 'lower_back'
  | 'glutes'
  | 'quads'
  | 'hamstrings'
  | 'calves';

export type MovementPattern =
  | 'warmup'
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'hinge'
  | 'squat'
  | 'lunge'
  | 'core'
  | 'isolation_push'
  | 'isolation_pull'
  | 'calves';

export type SessionFocus =
  | 'Upper Push'
  | 'Lower Pull'
  | 'Upper Pull'
  | 'Lower Push'
  | 'Full Body';

export type TrackingType = 'weight_reps' | 'bodyweight_reps' | 'timed';

export type ExerciseVisualKey =
  | 'jump_rope'
  | 'deadlift'
  | 'bench_press'
  | 'handstand'
  | 'squat'
  | 'overhead_press'
  | 'row'
  | 'pullup'
  | 'pushup'
  | 'lunge'
  | 'curl'
  | 'triceps'
  | 'plank'
  | 'glute_bridge'
  | 'calf_raise'
  | 'lateral_raise'
  | 'face_pull'
  | 'kettlebell_swing'
  | 'dip';

export interface ExerciseFormPhase {
  label: string;
  cue: string;
  durationSec: number;
}

export interface ExerciseVideoReference {
  provider: 'youtube';
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  embedAllowed: boolean;
  externalUrl: string;
}

export interface ExerciseDefinition {
  id: string;
  name: string;
  visual: ExerciseVisualKey;
  pattern: MovementPattern;
  trackingType: TrackingType;
  primaryMuscles: MuscleGroupId[];
  secondaryMuscles: MuscleGroupId[];
  requiredEquipment: EquipmentId[]; // All items in array must be available at location (empty or ['bodyweight'] = no equipment)
  contraindications: LimitationId[];
  isCompound: boolean;
  /** Optional relative fatigue multiplier (0.8–1.3, defaults to 1.0) for high-damage/lengthened lifts. */
  fatigueFactor?: number;
  defaultWeightLb: Record<ExperienceLevel, number>;
  weightIncrementLb: number;
  defaultRestSec: number;
  summaryCue: string;
  instructions: string[];
  videoDuration: string;
  videoRef?: ExerciseVideoReference;
  formPhases: ExerciseFormPhase[];
}

export interface PlannedSet {
  setNumber: number;
  targetReps: number; // reps OR seconds if trackingType === 'timed'
  targetWeightLb: number; // 0 for bodyweight/timed
  actualReps: number;
  actualWeightLb: number;
  completed: boolean;
  completedAt?: string;
}

export interface CompletedSetRecord {
  setNumber: number;
  actualReps: number;
  actualWeightLb: number;
  completed: true;
  completedAt: string;
}

export interface WorkoutExercise {
  instanceId: string;
  exerciseId: string;
  name: string;
  visual: ExerciseVisualKey;
  trackingType: TrackingType;
  plannedSets: number;
  targetReps: number;
  targetWeightLb: number;
  restSec: number;
  sets: PlannedSet[];
  effortRating: number | null; // 0-10 scale rated after final set
  adaptationNote?: string;
  /** Present when targetWeightLb was capped by the active location's equipment inventory. */
  locationCapLb?: number;
  /** Set when swapped manually in the current workout before completion so pre-workout check-in preserves it. */
  isCustomSwap?: boolean;
}

export interface ActiveWorkout {
  id: string;
  title: SessionFocus;
  dateISO: string; // YYYY-MM-DD local
  locationId: LocationId;
  estimatedMinutes: number;
  coachSummary: string;
  adaptationReason: string;
  startedAt: string | null; // ISO timestamp when user pressed Start Workout
  updatedAt?: string; // ISO timestamp for reconciliation
  exercises: WorkoutExercise[];
}

export interface CompletedWorkoutExercise {
  exerciseId: string;
  name: string;
  trackingType: TrackingType;
  setsCompleted: number;
  totalReps: number;
  topWeightLb: number;
  volumeLb: number;
  effortRating: number | null;
  completedSets?: CompletedSetRecord[];
}

export interface CompletedWorkout {
  id: string;
  sourceWorkoutId?: string;
  title: SessionFocus;
  completedAt: string; // ISO timestamp
  dateISO: string; // YYYY-MM-DD local
  durationMinutes: number;
  totalVolumeLb: number;
  exerciseCount: number;
  locationId: LocationId;
  averageEffort: number | null;
  exercises: CompletedWorkoutExercise[];
}

export interface ExerciseProgression {
  exerciseId: string;
  recommendedWeightLb: number;
  recommendedReps: number;
  lastEffort: number; // 0-10
  lastPerformedAt: string;
  lastNote: string;
}

export interface PlanSettings {
  goal: GoalId;
  limitations: LimitationId[];
  trainingFrequency: number; // days per week (2-6)
  durationMinutes: number; // 30, 45, 60, 75, 90
  experience: ExperienceLevel;
  workoutFormat: WorkoutFormat;
  activeLocation: LocationId;
  locationEquipment: Record<LocationId, EquipmentId[]>;
  customEquipmentByLocation: Record<LocationId, string[]>;
  /** Pinned replacement exercise IDs per session focus and slot index (from Plan lineup swaps). */
  exerciseSlotOverrides?: Partial<Record<SessionFocus, Record<string, string>>>;
  updatedAt?: string;
}

export type ReadinessTier = 'rested' | 'ready' | 'moderate' | 'recovering' | 'needs_recovery';

export type DailyReadinessRating = 1 | 2 | 3 | 4 | 5;

export interface RecoveryEngineOptions {
  /** Soft 7-day fractional hard-set threshold before applying a cumulative volume penalty (default 16). */
  hardSetThreshold?: number;
}

export interface MuscleReadinessItem {
  muscleId: MuscleGroupId;
  label: string;
  region: 'upper_push' | 'upper_pull' | 'lower' | 'core';
  readinessPct: number; // 0-100
  tier: ReadinessTier;
  statusLabel: string;
  hoursUntilFull: number;
  lastTrainedLabel: string;
  /** Rolling 7-day (168h) fractional hard sets (RPE >= 7; primary 1.0, secondary 0.42). */
  hardSets7d: number;
  /** Bounded readiness penalty applied when hardSets7d exceeds the soft MRV threshold. */
  volumePenaltyPct: number;
}

export interface RecoverySummary {
  overallScore: number;
  headline: string;
  detail: string;
  fatiguedMuscles: MuscleReadinessItem[];
  readyMuscles: MuscleReadinessItem[];
  recommendedFocus: SessionFocus;
  recommendedReason: string;
  /** Cross-body systemic fatigue bleed (percentage points) from heavy compound lifts (RPE >= 8). */
  systemicFatiguePct: number;
  muscles: Record<MuscleGroupId, MuscleReadinessItem>;
}

/**
 * Derived convenience snapshot persisted on workout completion.
 * Completed workouts remain the sole source of truth; this snapshot is always rebuildable.
 */
export interface RecoverySnapshot {
  derived: true;
  rebuildableFromHistory: true;
  lastAppliedWorkoutId: string | null;
  computedAt: string;
  overallScore: number;
  recommendedFocus: SessionFocus;
  muscles: Record<MuscleGroupId, Pick<MuscleReadinessItem, 'readinessPct' | 'tier' | 'statusLabel'>>;
}

export type SyncStatus =
  | 'local_only'
  | 'syncing'
  | 'synced'
  | 'offline_pending'
  | 'auth_paused'
  | 'error';

export interface RestTimerState {
  isOpen: boolean;
  isRunning: boolean;
  totalSeconds: number;
  remainingSeconds: number;
  endTimestamp: number | null;
  exerciseName?: string;
}
