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
  defaultWeightLb: Record<ExperienceLevel, number>;
  weightIncrementLb: number;
  defaultRestSec: number;
  summaryCue: string;
  instructions: string[];
  videoDuration: string;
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
}

export type ReadinessTier = 'rested' | 'ready' | 'moderate' | 'recovering' | 'needs_recovery';

export interface MuscleReadinessItem {
  muscleId: MuscleGroupId;
  label: string;
  region: 'upper_push' | 'upper_pull' | 'lower' | 'core';
  readinessPct: number; // 0-100
  tier: ReadinessTier;
  statusLabel: string;
  hoursUntilFull: number;
  lastTrainedLabel: string;
}

export interface RecoverySummary {
  overallScore: number;
  headline: string;
  detail: string;
  fatiguedMuscles: MuscleReadinessItem[];
  readyMuscles: MuscleReadinessItem[];
  recommendedFocus: SessionFocus;
  recommendedReason: string;
  muscles: Record<MuscleGroupId, MuscleReadinessItem>;
}

export interface RestTimerState {
  isOpen: boolean;
  isRunning: boolean;
  totalSeconds: number;
  remainingSeconds: number;
  endTimestamp: number | null;
  exerciseName?: string;
}
