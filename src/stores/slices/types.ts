import type { StateCreator } from 'zustand';
import type {
  ActiveWorkout,
  CompletedWorkout,
  CustomEquipmentItem,
  DailyReadinessRating,
  ExerciseProgression,
  LocationId,
  LocationInventoryAssignment,
  LocationResistanceConfig,
  PlanSettings,
  RecoverySummary,
  RestTimerState,
  SessionFocus,
} from '@/models/types';
import type { WorkoutWiseBackupV1 } from '@/utils/backup';

export type MutableLocationId = Exclude<LocationId, 'no_equipment'>;

export type PhotoUploaderFn = (
  uid: string,
  equipmentId: string,
  file: File,
) => Promise<{ photoPath: string; photoUrl: string }>;

export interface GuestBackupSnapshot {
  plan: PlanSettings;
  history: CompletedWorkout[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout;
  locationInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
  dailyReadinessByDate?: Record<string, DailyReadinessRating>;
  focusOverride?: SessionFocus | null;
  variationSeed: number;
  hasUserCustomizedPlan: boolean;
}

export interface InitialStoreSeed {
  plan: PlanSettings;
  history: CompletedWorkout[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout;
  locationInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
}

export interface SessionSlice {
  activeWorkout: ActiveWorkout;
  history: CompletedWorkout[];
  focusOverride: SessionFocus | null;
  variationSeed: number;

  // Transient UI utility state (excluded from localStorage persist)
  restTimer: RestTimerState;
  plateCalcOpen: boolean;
  plateCalcWeightLb: number;
  toastMessage: string | null;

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
  removeSet: (
    instanceId: string,
    setNumber: number,
  ) => { removed: boolean; allSetsCompleted: boolean };
  replaceExercise: (
    instanceId: string,
    newExerciseId: string,
    options?: { allowDiscardCompleted?: boolean },
  ) => { replaced: boolean; reason?: 'not_found' | 'same_exercise' | 'has_completed_sets' };
  replacePlanExercise: (
    slotIndex: number,
    newExerciseId: string,
  ) => { replaced: boolean; reason?: 'not_found' | 'same_exercise' | 'has_completed_sets' };
  clearPlanExerciseOverrides: (focus?: SessionFocus) => void;
  toggleSetCompleteQuick: (instanceId: string) => void;
  completeWorkout: (expectedWorkoutId?: string) => CompletedWorkout | null;

  // Utilities (Rest Timer, Plate Calc, Toast)
  openRestTimer: (seconds?: number, exerciseName?: string, autoStart?: boolean) => void;
  closeRestTimer: () => void;
  startRestTimer: (seconds?: number) => void;
  pauseRestTimer: () => void;
  resetRestTimer: () => void;
  adjustRestTimer: (deltaSeconds: number) => void;
  tickRestTimer: () => boolean;

  openPlateCalc: (initialWeightLb?: number) => void;
  closePlateCalc: () => void;
  setPlateCalcWeight: (weightLb: number) => void;

  showToast: (message: string) => void;
  clearToast: () => void;
}

export interface RecoverySlice {
  dailyReadinessByDate: Record<string, DailyReadinessRating>;

  setDailyReadinessRating: (
    rating: DailyReadinessRating,
    dateISO?: string,
    options?: { startSession?: boolean },
  ) => void;
}

export interface ProgressionSlice {
  progressions: Record<string, ExerciseProgression>;

  submitExerciseEffort: (instanceId: string, effortRating: number) => void;
}

export interface SyncSlice {
  plan: PlanSettings;
  locationInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
  hasUserCustomizedPlan: boolean;

  // Transient cloud & pagination state (excluded from localStorage persist)
  activeUid: string | null;
  hasMoreHistory: boolean;
  isLoadingMoreHistory: boolean;

  // Cloud account lifecycle
  connectCloudAccount: (uid: string) => void;
  disconnectCloudAccount: () => void;
  loadMoreHistory: () => Promise<void>;
  flushPendingCustomEquipmentPhotos: (
    uploaderOverride?: PhotoUploaderFn,
  ) => Promise<{ uploadedCount: number; failedCount: number }>;

  // Plan & Equipment actions
  updatePlan: (patch: Partial<PlanSettings>) => void;
  setActiveLocation: (locationId: LocationId) => void;
  toggleLocationEquipment: (locationId: LocationId, equipmentId: string) => void;
  assignEquipmentToLocation: (
    locationId: MutableLocationId,
    equipmentType: 'standard' | 'custom',
    equipmentId: string,
    configNote?: string,
    resistanceConfig?: LocationResistanceConfig,
  ) => void;
  unassignEquipmentFromLocation: (
    locationId: MutableLocationId,
    equipmentType: 'standard' | 'custom',
    equipmentId: string,
  ) => void;
  updateAssignmentConfig: (
    assignmentId: string,
    configNote: string,
    resistanceConfig?: LocationResistanceConfig,
  ) => void;
  upsertCustomEquipment: (
    item: CustomEquipmentItem,
    assignedLocations: Array<{ locationId: MutableLocationId; configNote?: string }>,
  ) => void;
  deleteCustomEquipmentItem: (equipmentId: string) => void;
  addCustomEquipment: (locationId: LocationId, label: string) => void;
  removeCustomEquipment: (locationId: LocationId, label: string) => void;
  resetLocationEquipment: (locationId: LocationId) => void;
  restoreBackup: (payload: WorkoutWiseBackupV1) => RecoverySummary;
  resetDemoData: () => void;
}

export type WorkoutStoreState = SessionSlice & RecoverySlice & ProgressionSlice & SyncSlice;

export type WorkoutSliceCreator<TSlice> = StateCreator<
  WorkoutStoreState,
  [['zustand/persist', unknown]],
  [],
  TSlice
>;
