import type { Unsubscribe } from 'firebase/firestore';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  createDefaultInventoryAssignments,
  formatResistanceConfig,
  getDefaultResistanceConfig,
  makeAssignmentId,
  resolveEffectiveEquipmentForLocation,
} from '@/data/equipmentCatalog';
import { EXERCISE_MAP } from '@/data/exercises';
import { DEFAULT_LOCATION_EQUIPMENT, LOCATION_META } from '@/data/metadata';
import {
  createSampleHistory,
  createSampleProgressions,
  DEFAULT_PLAN_SETTINGS,
} from '@/data/sampleData';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import {
  computeProgressionFromEffort,
  generateAdaptiveWorkout,
} from '@/engine/workoutGenerator';
import {
  buildDerivedRecoverySnapshot,
  shouldAcceptRemoteUpdate,
} from '@/mappers/firestoreMappers';
import type {
  ActiveWorkout,
  CompletedSetRecord,
  CompletedWorkout,
  CompletedWorkoutExercise,
  CustomEquipmentItem,
  EquipmentId,
  ExerciseProgression,
  LocationId,
  LocationInventoryAssignment,
  LocationResistanceConfig,
  PlanSettings,
  RestTimerState,
  SessionFocus,
} from '@/models/types';
import {
  commitCompletedWorkoutBatch,
  deleteCustomEquipmentFromCloud,
  deleteCustomEquipmentPhoto,
  deleteInventoryAssignmentFromCloud,
  loadOlderWorkoutsPage,
  saveActiveWorkoutToCloud,
  saveCustomEquipmentToCloud,
  saveInventoryAssignmentToCloud,
  savePlanToCloud,
  saveProgressionsToCloud,
  subscribeToUserWorkspace,
  uploadCustomEquipmentPhoto,
} from '@/services/workoutSyncService';
import { useAuthStore } from '@/stores/authStore';
import { getLocalDateISO } from '@/utils/dateUtils';

const GUEST_BACKUP_KEY = 'workout-wise-guest-backup-v1';

type MutableLocationId = Exclude<LocationId, 'no_equipment'>;

interface GuestBackupSnapshot {
  plan: PlanSettings;
  history: CompletedWorkout[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout;
  locationInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
  variationSeed: number;
  hasUserCustomizedPlan: boolean;
}

let activeCloudUnsub: Unsubscribe | null = null;
let isFlushingPendingPhotos = false;

type PhotoUploaderFn = (
  uid: string,
  equipmentId: string,
  file: File,
) => Promise<{ photoPath: string; photoUrl: string }>;

function dataUrlToImageFile(dataUrl: string, equipmentId: string): File {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  const mime = match?.[1] || 'image/jpeg';
  const base64 = match?.[2] || '';
  const binary =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  return new File([bytes], `${equipmentId}.${ext}`, { type: mime });
}

function safeReadGuestBackup(): GuestBackupSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(GUEST_BACKUP_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GuestBackupSnapshot;
  } catch {
    return null;
  }
}

function safeWriteGuestBackup(snapshot: GuestBackupSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GUEST_BACKUP_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / unavailable errors in tests
  }
}

function deriveLocationEquipmentMap(
  inventory: LocationInventoryAssignment[],
  customEquipment: CustomEquipmentItem[],
): Record<LocationId, EquipmentId[]> {
  return {
    gym: resolveEffectiveEquipmentForLocation('gym', inventory, customEquipment),
    hotel: resolveEffectiveEquipmentForLocation('hotel', inventory, customEquipment),
    home: resolveEffectiveEquipmentForLocation('home', inventory, customEquipment),
    no_equipment: ['bodyweight'],
  };
}

function runCloudWrite(task: () => Promise<void>): void {
  const authState = useAuthStore.getState();
  authState.incrementPendingWrites();
  void task()
    .then(() => {
      useAuthStore.getState().decrementPendingWrites();
      useAuthStore.getState().markSyncedNow();
    })
    .catch((err) => {
      useAuthStore.getState().decrementPendingWrites();
      const code = (err as { code?: string })?.code ?? '';
      const message = err instanceof Error ? err.message : 'Cloud sync paused.';
      if (code === 'permission-denied' || code === 'unauthenticated') {
        useAuthStore.getState().setSyncStatus('auth_paused', 'Sign in again to resume cloud sync.');
      } else if (!useAuthStore.getState().isOnline) {
        useAuthStore.getState().setSyncStatus('offline_pending');
      } else {
        useAuthStore.getState().setSyncStatus('error', message);
      }
    });
}

interface WorkoutStoreState {
  plan: PlanSettings;
  history: CompletedWorkout[];
  progressions: Record<string, ExerciseProgression>;
  activeWorkout: ActiveWorkout;
  locationInventory: LocationInventoryAssignment[];
  customEquipment: CustomEquipmentItem[];
  variationSeed: number;
  hasUserCustomizedPlan: boolean;

  // Transient cloud & pagination state (excluded from localStorage persist)
  activeUid: string | null;
  hasMoreHistory: boolean;
  isLoadingMoreHistory: boolean;

  // Transient UI state (excluded from localStorage persist)
  restTimer: RestTimerState;
  plateCalcOpen: boolean;
  plateCalcWeightLb: number;
  toastMessage: string | null;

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
  toggleSetCompleteQuick: (instanceId: string) => void;
  submitExerciseEffort: (instanceId: string, effortRating: number) => void;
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
  resetDemoData: () => void;
}

function createInitialState() {
  const nowISO = new Date().toISOString();
  const plan: PlanSettings = {
    ...DEFAULT_PLAN_SETTINGS,
    locationEquipment: {
      gym: [...DEFAULT_LOCATION_EQUIPMENT.gym],
      hotel: [...DEFAULT_LOCATION_EQUIPMENT.hotel],
      home: [...DEFAULT_LOCATION_EQUIPMENT.home],
      no_equipment: [...DEFAULT_LOCATION_EQUIPMENT.no_equipment],
    },
    customEquipmentByLocation: {
      gym: [...DEFAULT_PLAN_SETTINGS.customEquipmentByLocation.gym],
      hotel: [...DEFAULT_PLAN_SETTINGS.customEquipmentByLocation.hotel],
      home: [...DEFAULT_PLAN_SETTINGS.customEquipmentByLocation.home],
      no_equipment: [...DEFAULT_PLAN_SETTINGS.customEquipmentByLocation.no_equipment],
    },
    updatedAt: nowISO,
  };
  const locationInventory = createDefaultInventoryAssignments(plan.locationEquipment, nowISO);
  const customEquipment: CustomEquipmentItem[] = [];
  const history = createSampleHistory();
  const progressions = createSampleProgressions();
  const recovery = computeRecoverySummary(history, plan.workoutFormat);
  const activeWorkout = generateAdaptiveWorkout({
    plan,
    recovery,
    progressions,
    locationInventory,
    customEquipment,
    variationSeed: 0,
  });
  return {
    plan,
    history,
    progressions,
    activeWorkout,
    locationInventory,
    customEquipment,
  };
}

const initial = createInitialState();

const DEFAULT_REST_TIMER: RestTimerState = {
  isOpen: false,
  isRunning: false,
  totalSeconds: 90,
  remainingSeconds: 90,
  endTimestamp: null,
};

export const useWorkoutStore = create<WorkoutStoreState>()(
  persist(
    (set, get) => ({
      plan: initial.plan,
      history: initial.history,
      progressions: initial.progressions,
      activeWorkout: initial.activeWorkout,
      locationInventory: initial.locationInventory,
      customEquipment: initial.customEquipment,
      variationSeed: 0,
      hasUserCustomizedPlan: false,

      activeUid: null,
      hasMoreHistory: false,
      isLoadingMoreHistory: false,

      restTimer: DEFAULT_REST_TIMER,
      plateCalcOpen: false,
      plateCalcWeightLb: 135,
      toastMessage: null,

      connectCloudAccount: (uid) => {
        if (activeCloudUnsub) {
          activeCloudUnsub();
          activeCloudUnsub = null;
        }

        const current = get();
        // Preserve untouched guest data before switching into the signed-in cloud account
        if (!current.activeUid) {
          safeWriteGuestBackup({
            plan: current.plan,
            history: current.history,
            progressions: current.progressions,
            activeWorkout: current.activeWorkout,
            locationInventory: current.locationInventory,
            customEquipment: current.customEquipment,
            variationSeed: current.variationSeed,
            hasUserCustomizedPlan: current.hasUserCustomizedPlan,
          });
        }

        // Start cloud workout history clean: NEVER upload demo workouts or sample progressions.
        // Preserve only clearly user-entered Plan / equipment preferences.
        const nowISO = new Date().toISOString();
        const preservedPlan = current.hasUserCustomizedPlan
          ? { ...current.plan, updatedAt: current.plan.updatedAt ?? nowISO }
          : {
              ...DEFAULT_PLAN_SETTINGS,
              locationEquipment: {
                gym: [...DEFAULT_LOCATION_EQUIPMENT.gym],
                hotel: [...DEFAULT_LOCATION_EQUIPMENT.hotel],
                home: [...DEFAULT_LOCATION_EQUIPMENT.home],
                no_equipment: [...DEFAULT_LOCATION_EQUIPMENT.no_equipment],
              },
              customEquipmentByLocation: {
                gym: [],
                hotel: [],
                home: [],
                no_equipment: ['Wall Support', 'Open Floor'],
              },
              updatedAt: nowISO,
            };

        const preservedInventory = current.hasUserCustomizedPlan
          ? current.locationInventory
          : createDefaultInventoryAssignments(preservedPlan.locationEquipment, nowISO);

        const preservedCustom = current.hasUserCustomizedPlan ? current.customEquipment : [];

        const cleanRecovery = computeRecoverySummary([], preservedPlan.workoutFormat);
        const cleanWorkout = generateAdaptiveWorkout({
          plan: preservedPlan,
          recovery: cleanRecovery,
          progressions: {},
          locationInventory: preservedInventory,
          customEquipment: preservedCustom,
          variationSeed: 0,
        });

        set({
          activeUid: uid,
          plan: preservedPlan,
          history: [],
          progressions: {},
          activeWorkout: cleanWorkout,
          locationInventory: preservedInventory,
          customEquipment: preservedCustom,
          hasMoreHistory: false,
          toastMessage: 'Signed in — syncing with cloud account.',
        });

        // Track per-location inventory snapshots independently so locations never clobber each other
        const remoteInventoryByLoc: Record<MutableLocationId, LocationInventoryAssignment[]> = {
          gym: preservedInventory.filter((a) => a.locationId === 'gym'),
          hotel: preservedInventory.filter((a) => a.locationId === 'hotel'),
          home: preservedInventory.filter((a) => a.locationId === 'home'),
        };

        let initializedRemotePlan = false;

        activeCloudUnsub = subscribeToUserWorkspace(uid, {
          onPlan: (remotePlan, meta) => {
            if (get().activeUid !== uid) return;
            if (!remotePlan) {
              if (!initializedRemotePlan && !meta.fromCache) {
                initializedRemotePlan = true;
                // Push only user-entered Plan / equipment settings on a brand-new cloud account
                if (current.hasUserCustomizedPlan) {
                  runCloudWrite(async () => {
                    await savePlanToCloud(uid, preservedPlan);
                    for (const assignment of preservedInventory) {
                      await saveInventoryAssignmentToCloud(uid, assignment);
                    }
                    for (const item of preservedCustom) {
                      await saveCustomEquipmentToCloud(uid, item);
                    }
                  });
                }
              }
              return;
            }

            initializedRemotePlan = true;
            const localPlan = get().plan;
            if (
              shouldAcceptRemoteUpdate({
                localUpdatedAt: localPlan.updatedAt,
                remoteUpdatedAt: remotePlan.updatedAt,
                hasPendingLocalWrites: meta.hasPendingWrites,
              })
            ) {
              set({ plan: remotePlan });
            }
            useAuthStore.getState().markSyncedNow();
          },

          onActiveWorkout: (remoteWorkout, meta) => {
            if (get().activeUid !== uid) return;
            if (!remoteWorkout) return;
            const localWorkout = get().activeWorkout;
            if (
              shouldAcceptRemoteUpdate({
                localUpdatedAt: localWorkout.updatedAt,
                remoteUpdatedAt: remoteWorkout.updatedAt,
                hasPendingLocalWrites: meta.hasPendingWrites,
              })
            ) {
              set({ activeWorkout: remoteWorkout });
            }
          },

          onWorkouts: (workouts, meta) => {
            if (get().activeUid !== uid) return;
            set({
              history: workouts,
              hasMoreHistory: meta.hasMoreHistory,
            });
            useAuthStore.getState().markSyncedNow();
          },

          onProgressions: (progressions, meta) => {
            if (get().activeUid !== uid || meta.hasPendingWrites) return;
            set({ progressions });
          },

          onCustomEquipment: (items) => {
            if (get().activeUid !== uid) return;
            const localById = new Map(get().customEquipment.map((c) => [c.id, c]));
            // Preserve local pendingPhotoDataUrl when remote doc does not yet have a Storage photoUrl
            const merged = items.map((remoteItem) => {
              const localItem = localById.get(remoteItem.id);
              if (!remoteItem.photoUrl && localItem?.pendingPhotoDataUrl) {
                return { ...remoteItem, pendingPhotoDataUrl: localItem.pendingPhotoDataUrl };
              }
              return remoteItem;
            });
            const inv = get().locationInventory;
            const nextMap = deriveLocationEquipmentMap(inv, merged);
            set((state) => ({
              customEquipment: merged,
              plan: { ...state.plan, locationEquipment: nextMap },
            }));
          },

          onInventoryForLocation: (locationId, assignments) => {
            if (get().activeUid !== uid) return;
            if (assignments.length === 0) return;
            remoteInventoryByLoc[locationId] = assignments;
            const combined = [
              ...remoteInventoryByLoc.gym,
              ...remoteInventoryByLoc.hotel,
              ...remoteInventoryByLoc.home,
            ];
            const nextMap = deriveLocationEquipmentMap(combined, get().customEquipment);
            set((state) => ({
              locationInventory: combined,
              plan: { ...state.plan, locationEquipment: nextMap },
            }));
          },

          onError: (err) => {
            const code = (err as { code?: string })?.code ?? '';
            if (code === 'permission-denied' || code === 'unauthenticated') {
              useAuthStore
                .getState()
                .setSyncStatus('auth_paused', 'Sign in again to resume cloud sync.');
            } else {
              useAuthStore.getState().setSyncStatus('error', err.message);
            }
          },
        });
        // Attempt to upload any locally queued custom equipment photos once connected
        if (useAuthStore.getState().isOnline) {
          void get().flushPendingCustomEquipmentPhotos();
        }
      },

      disconnectCloudAccount: () => {
        if (activeCloudUnsub) {
          activeCloudUnsub();
          activeCloudUnsub = null;
        }

        // Clear account-specific in-memory state and restore untouched guest data
        const backup = safeReadGuestBackup();
        if (backup) {
          set({
            activeUid: null,
            plan: backup.plan,
            history: backup.history,
            progressions: backup.progressions,
            activeWorkout: backup.activeWorkout,
            locationInventory: backup.locationInventory,
            customEquipment: backup.customEquipment,
            variationSeed: backup.variationSeed,
            hasUserCustomizedPlan: backup.hasUserCustomizedPlan,
            hasMoreHistory: false,
            isLoadingMoreHistory: false,
            toastMessage: 'Signed out — local offline mode active.',
          });
        } else {
          const fresh = createInitialState();
          set({
            activeUid: null,
            plan: fresh.plan,
            history: fresh.history,
            progressions: fresh.progressions,
            activeWorkout: fresh.activeWorkout,
            locationInventory: fresh.locationInventory,
            customEquipment: fresh.customEquipment,
            variationSeed: 0,
            hasUserCustomizedPlan: false,
            hasMoreHistory: false,
            isLoadingMoreHistory: false,
            toastMessage: 'Signed out — local offline mode active.',
          });
        }
      },

      loadMoreHistory: async () => {
        const { activeUid, history, hasMoreHistory, isLoadingMoreHistory } = get();
        if (!activeUid || !hasMoreHistory || isLoadingMoreHistory || history.length === 0) return;

        set({ isLoadingMoreHistory: true });
        try {
          const oldest = history[history.length - 1];
          const page = await loadOlderWorkoutsPage(activeUid, oldest.completedAt);
          const existingIds = new Set(history.map((w) => w.sourceWorkoutId ?? w.id));
          const uniqueOlder = page.workouts.filter(
            (w) => !existingIds.has(w.sourceWorkoutId ?? w.id),
          );
          set({
            history: [...history, ...uniqueOlder],
            hasMoreHistory: page.hasMore,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Unable to load older workouts.';
          set({ toastMessage: msg });
        } finally {
          set({ isLoadingMoreHistory: false });
        }
      },

      flushPendingCustomEquipmentPhotos: async (uploaderOverride) => {
        const uid = get().activeUid;
        if (!uid || isFlushingPendingPhotos) {
          return { uploadedCount: 0, failedCount: 0 };
        }
        if (!uploaderOverride && !useAuthStore.getState().isOnline) {
          return { uploadedCount: 0, failedCount: 0 };
        }

        const pendingItems = get().customEquipment.filter((item) =>
          Boolean(item.pendingPhotoDataUrl),
        );
        if (pendingItems.length === 0) {
          return { uploadedCount: 0, failedCount: 0 };
        }

        const uploader = uploaderOverride ?? uploadCustomEquipmentPhoto;
        isFlushingPendingPhotos = true;
        let uploadedCount = 0;
        let failedCount = 0;

        try {
          for (const item of pendingItems) {
            if (get().activeUid !== uid) break;
            if (!item.pendingPhotoDataUrl) continue;

            try {
              const file = dataUrlToImageFile(item.pendingPhotoDataUrl, item.id);
              const uploaded = await uploader(uid, item.id, file);
              const nowISO = new Date().toISOString();

              let updatedRecord: CustomEquipmentItem | null = null;
              set((state) => ({
                customEquipment: state.customEquipment.map((existing) => {
                  if (existing.id !== item.id) return existing;
                  updatedRecord = {
                    ...existing,
                    ownerUid: uid,
                    photoPath: uploaded.photoPath,
                    photoUrl: uploaded.photoUrl,
                    pendingPhotoDataUrl: undefined,
                    updatedAt: nowISO,
                  };
                  return updatedRecord;
                }),
              }));

              if (updatedRecord && !uploaderOverride) {
                const recordToSave = updatedRecord;
                runCloudWrite(() => saveCustomEquipmentToCloud(uid, recordToSave));
              }
              uploadedCount += 1;
            } catch {
              // Keep pendingPhotoDataUrl intact for a future retry
              failedCount += 1;
            }
          }

          if (uploadedCount > 0) {
            set({
              toastMessage: `Uploaded ${uploadedCount} queued equipment photo${
                uploadedCount === 1 ? '' : 's'
              }.`,
            });
          }
        } finally {
          isFlushingPendingPhotos = false;
        }

        return { uploadedCount, failedCount };
      },

      updatePlan: (patch) => {
        const nowISO = new Date().toISOString();
        const nextPlan: PlanSettings = { ...get().plan, ...patch, updatedAt: nowISO };
        const { history, progressions, variationSeed, locationInventory, customEquipment, activeUid } =
          get();
        const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions,
          locationInventory,
          customEquipment,
          variationSeed,
        });
        set({
          plan: nextPlan,
          activeWorkout: nextWorkout,
          hasUserCustomizedPlan: true,
          toastMessage: 'Plan updated — today’s workout adapted.',
        });
        if (activeUid) {
          runCloudWrite(async () => {
            await savePlanToCloud(activeUid, nextPlan);
            await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      setActiveLocation: (locationId) => {
        const currentPlan = get().plan;
        if (currentPlan.activeLocation === locationId) return;
        const nowISO = new Date().toISOString();
        const nextPlan: PlanSettings = {
          ...currentPlan,
          activeLocation: locationId,
          updatedAt: nowISO,
        };
        const { history, progressions, variationSeed, locationInventory, customEquipment, activeUid } =
          get();
        const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions,
          locationInventory,
          customEquipment,
          variationSeed,
        });
        set({
          plan: nextPlan,
          activeWorkout: nextWorkout,
          hasUserCustomizedPlan: true,
          toastMessage: `Switched location — workout rebuilt for available equipment.`,
        });
        if (activeUid) {
          runCloudWrite(async () => {
            await savePlanToCloud(activeUid, nextPlan);
            await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      assignEquipmentToLocation: (
        locationId,
        equipmentType,
        equipmentId,
        configNote,
        resistanceConfig,
      ) => {
        const nowISO = new Date().toISOString();
        const id = makeAssignmentId(locationId, equipmentType, equipmentId);
        const { locationInventory, customEquipment, plan, history, progressions, variationSeed, activeUid } =
          get();
        const existingIdx = locationInventory.findIndex((a) => a.id === id);
        const resolvedResistance =
          resistanceConfig ??
          (existingIdx >= 0 ? locationInventory[existingIdx].resistanceConfig : undefined) ??
          (equipmentType === 'standard'
            ? getDefaultResistanceConfig(locationId, equipmentId)
            : undefined);
        const resolvedNote =
          configNote?.trim() ||
          formatResistanceConfig(resolvedResistance) ||
          (existingIdx >= 0 ? locationInventory[existingIdx].configNote : undefined);

        const assignment: LocationInventoryAssignment = {
          id,
          locationId,
          equipmentType,
          equipmentId,
          configNote: resolvedNote,
          ...(resolvedResistance ? { resistanceConfig: resolvedResistance } : {}),
          assignedAt: existingIdx >= 0 ? locationInventory[existingIdx].assignedAt : nowISO,
          updatedAt: nowISO,
        };

        const nextInventory =
          existingIdx >= 0
            ? locationInventory.map((a, i) => (i === existingIdx ? assignment : a))
            : [...locationInventory, assignment];

        const nextPlan: PlanSettings = {
          ...plan,
          locationEquipment: deriveLocationEquipmentMap(nextInventory, customEquipment),
          updatedAt: nowISO,
        };

        const updates: Partial<WorkoutStoreState> = {
          locationInventory: nextInventory,
          plan: nextPlan,
          hasUserCustomizedPlan: true,
        };

        let nextWorkout: ActiveWorkout | null = null;
        if (plan.activeLocation === locationId) {
          const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
          nextWorkout = generateAdaptiveWorkout({
            plan: nextPlan,
            recovery,
            progressions,
            locationInventory: nextInventory,
            customEquipment,
            variationSeed,
          });
          updates.activeWorkout = nextWorkout;
        }

        set(updates);
        if (activeUid) {
          runCloudWrite(async () => {
            await saveInventoryAssignmentToCloud(activeUid, assignment);
            await savePlanToCloud(activeUid, nextPlan);
            if (nextWorkout) await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      unassignEquipmentFromLocation: (locationId, equipmentType, equipmentId) => {
        const nowISO = new Date().toISOString();
        const id = makeAssignmentId(locationId, equipmentType, equipmentId);
        const { locationInventory, customEquipment, plan, history, progressions, variationSeed, activeUid } =
          get();

        const nextInventory = locationInventory.filter((a) => a.id !== id);
        const nextPlan: PlanSettings = {
          ...plan,
          locationEquipment: deriveLocationEquipmentMap(nextInventory, customEquipment),
          updatedAt: nowISO,
        };

        const updates: Partial<WorkoutStoreState> = {
          locationInventory: nextInventory,
          plan: nextPlan,
          hasUserCustomizedPlan: true,
        };

        let nextWorkout: ActiveWorkout | null = null;
        if (plan.activeLocation === locationId) {
          const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
          nextWorkout = generateAdaptiveWorkout({
            plan: nextPlan,
            recovery,
            progressions,
            locationInventory: nextInventory,
            customEquipment,
            variationSeed,
          });
          updates.activeWorkout = nextWorkout;
        }

        set(updates);
        if (activeUid) {
          runCloudWrite(async () => {
            await deleteInventoryAssignmentFromCloud(activeUid, locationId, id);
            await savePlanToCloud(activeUid, nextPlan);
            if (nextWorkout) await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      updateAssignmentConfig: (assignmentId, configNote, resistanceConfig) => {
        const nowISO = new Date().toISOString();
        const {
          locationInventory,
          customEquipment,
          plan,
          history,
          progressions,
          variationSeed,
          activeUid,
        } = get();
        let updated: LocationInventoryAssignment | null = null;
        const nextInventory = locationInventory.map((a) => {
          if (a.id !== assignmentId) return a;
          const nextResistance = resistanceConfig !== undefined ? resistanceConfig : a.resistanceConfig;
          const nextNote =
            configNote.trim() || formatResistanceConfig(nextResistance) || undefined;
          updated = {
            ...a,
            configNote: nextNote,
            ...(nextResistance ? { resistanceConfig: nextResistance } : { resistanceConfig: undefined }),
            updatedAt: nowISO,
          };
          return updated;
        });
        if (!updated) return;

        const savedAssignment: LocationInventoryAssignment = updated;
        let nextWorkout: ActiveWorkout | null = null;
        if (plan.activeLocation === savedAssignment.locationId) {
          const recovery = computeRecoverySummary(history, plan.workoutFormat);
          nextWorkout = generateAdaptiveWorkout({
            plan,
            recovery,
            progressions,
            locationInventory: nextInventory,
            customEquipment,
            variationSeed,
          });
        }

        set({
          locationInventory: nextInventory,
          ...(nextWorkout ? { activeWorkout: nextWorkout } : {}),
          hasUserCustomizedPlan: true,
        });
        if (activeUid) {
          runCloudWrite(async () => {
            await saveInventoryAssignmentToCloud(activeUid, savedAssignment);
            if (nextWorkout) await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      upsertCustomEquipment: (item, assignedLocations) => {
        const nowISO = new Date().toISOString();
        const { customEquipment, locationInventory, plan, history, progressions, variationSeed, activeUid } =
          get();
        const normalizedItem: CustomEquipmentItem = {
          ...item,
          ownerUid: activeUid ?? item.ownerUid ?? 'local',
          title: item.title.trim(),
          description: item.description.trim(),
          specs: item.specs?.trim() || undefined,
          updatedAt: nowISO,
        };

        const exists = customEquipment.some((c) => c.id === normalizedItem.id);
        const nextCustom = exists
          ? customEquipment.map((c) => (c.id === normalizedItem.id ? normalizedItem : c))
          : [...customEquipment, normalizedItem];

        // Explicit per-location assignment reconciliation (never auto-moves unrelated items)
        const desiredLocSet = new Set(assignedLocations.map((l) => l.locationId));
        const previousForItem = locationInventory.filter(
          (a) => a.equipmentType === 'custom' && a.equipmentId === normalizedItem.id,
        );
        const removedAssignments = previousForItem.filter((a) => !desiredLocSet.has(a.locationId));

        let nextInventory = locationInventory.filter(
          (a) => !(a.equipmentType === 'custom' && a.equipmentId === normalizedItem.id),
        );

        const newAssignments: LocationInventoryAssignment[] = assignedLocations.map((entry) => {
          const prev = previousForItem.find((a) => a.locationId === entry.locationId);
          return {
            id: makeAssignmentId(entry.locationId, 'custom', normalizedItem.id),
            locationId: entry.locationId,
            equipmentType: 'custom',
            equipmentId: normalizedItem.id,
            configNote: entry.configNote?.trim() || prev?.configNote || normalizedItem.specs,
            assignedAt: prev?.assignedAt ?? nowISO,
            updatedAt: nowISO,
          };
        });

        nextInventory = [...nextInventory, ...newAssignments];

        const nextPlan: PlanSettings = {
          ...plan,
          locationEquipment: deriveLocationEquipmentMap(nextInventory, nextCustom),
          updatedAt: nowISO,
        };

        const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions,
          locationInventory: nextInventory,
          customEquipment: nextCustom,
          variationSeed,
        });

        set({
          customEquipment: nextCustom,
          locationInventory: nextInventory,
          plan: nextPlan,
          activeWorkout: nextWorkout,
          hasUserCustomizedPlan: true,
          toastMessage: exists
            ? `Updated "${normalizedItem.title}".`
            : `Saved "${normalizedItem.title}" to your equipment library.`,
        });

        if (activeUid) {
          runCloudWrite(async () => {
            await saveCustomEquipmentToCloud(activeUid, normalizedItem);
            for (const rem of removedAssignments) {
              await deleteInventoryAssignmentFromCloud(activeUid, rem.locationId, rem.id);
            }
            for (const add of newAssignments) {
              await saveInventoryAssignmentToCloud(activeUid, add);
            }
            await savePlanToCloud(activeUid, nextPlan);
            await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      deleteCustomEquipmentItem: (equipmentId) => {
        const nowISO = new Date().toISOString();
        const { customEquipment, locationInventory, plan, history, progressions, variationSeed, activeUid } =
          get();
        const target = customEquipment.find((c) => c.id === equipmentId);
        if (!target) return;

        const nextCustom = customEquipment.filter((c) => c.id !== equipmentId);
        const removedAssignments = locationInventory.filter(
          (a) => a.equipmentType === 'custom' && a.equipmentId === equipmentId,
        );
        const nextInventory = locationInventory.filter(
          (a) => !(a.equipmentType === 'custom' && a.equipmentId === equipmentId),
        );

        const nextPlan: PlanSettings = {
          ...plan,
          locationEquipment: deriveLocationEquipmentMap(nextInventory, nextCustom),
          updatedAt: nowISO,
        };

        const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan: nextPlan,
          recovery,
          progressions,
          locationInventory: nextInventory,
          customEquipment: nextCustom,
          variationSeed,
        });

        set({
          customEquipment: nextCustom,
          locationInventory: nextInventory,
          plan: nextPlan,
          activeWorkout: nextWorkout,
          hasUserCustomizedPlan: true,
          toastMessage: `Removed "${target.title}".`,
        });

        if (activeUid) {
          runCloudWrite(async () => {
            await deleteCustomEquipmentFromCloud(activeUid, equipmentId);
            await deleteCustomEquipmentPhoto(target.photoPath);
            for (const rem of removedAssignments) {
              await deleteInventoryAssignmentFromCloud(activeUid, rem.locationId, rem.id);
            }
            await savePlanToCloud(activeUid, nextPlan);
            await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      toggleLocationEquipment: (locationId, equipmentId) => {
        if (locationId === 'no_equipment') return;
        const id = makeAssignmentId(locationId, 'standard', equipmentId);
        const hasAssignment = get().locationInventory.some((a) => a.id === id);
        if (hasAssignment) {
          get().unassignEquipmentFromLocation(locationId, 'standard', equipmentId);
        } else {
          get().assignEquipmentToLocation(locationId, 'standard', equipmentId);
        }
      },

      addCustomEquipment: (locationId, rawLabel) => {
        const cleaned = rawLabel.trim();
        if (!cleaned) return;
        const currentPlan = get().plan;
        const customMap = currentPlan.customEquipmentByLocation ?? {
          gym: [],
          hotel: [],
          home: [],
          no_equipment: [],
        };
        const existing = customMap[locationId] ?? [];
        if (existing.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
          return;
        }
        const nextPlan: PlanSettings = {
          ...currentPlan,
          customEquipmentByLocation: {
            ...customMap,
            [locationId]: [...existing, cleaned],
          },
          updatedAt: new Date().toISOString(),
        };
        set({
          plan: nextPlan,
          hasUserCustomizedPlan: true,
          toastMessage: `Added "${cleaned}" to ${LOCATION_META[locationId].label}.`,
        });
        const uid = get().activeUid;
        if (uid) {
          runCloudWrite(() => savePlanToCloud(uid, nextPlan));
        }
      },

      removeCustomEquipment: (locationId, label) => {
        const currentPlan = get().plan;
        const customMap = currentPlan.customEquipmentByLocation ?? {
          gym: [],
          hotel: [],
          home: [],
          no_equipment: [],
        };
        const existing = customMap[locationId] ?? [];
        const nextPlan: PlanSettings = {
          ...currentPlan,
          customEquipmentByLocation: {
            ...customMap,
            [locationId]: existing.filter((item) => item !== label),
          },
          updatedAt: new Date().toISOString(),
        };
        set({ plan: nextPlan, hasUserCustomizedPlan: true });
        const uid = get().activeUid;
        if (uid) {
          runCloudWrite(() => savePlanToCloud(uid, nextPlan));
        }
      },

      resetLocationEquipment: (locationId) => {
        const nowISO = new Date().toISOString();
        const currentPlan = get().plan;
        const { locationInventory, customEquipment, history, progressions, variationSeed, activeUid } =
          get();

        let nextInventory = locationInventory;
        const removedIds: string[] = [];
        const addedAssignments: LocationInventoryAssignment[] = [];

        if (locationId !== 'no_equipment') {
          const prevForLoc = locationInventory.filter((a) => a.locationId === locationId);
          for (const prev of prevForLoc) removedIds.push(prev.id);

          const defaults = createDefaultInventoryAssignments(
            {
              gym: locationId === 'gym' ? [...DEFAULT_LOCATION_EQUIPMENT.gym] : [],
              hotel: locationId === 'hotel' ? [...DEFAULT_LOCATION_EQUIPMENT.hotel] : [],
              home: locationId === 'home' ? [...DEFAULT_LOCATION_EQUIPMENT.home] : [],
              no_equipment: ['bodyweight'],
            },
            nowISO,
          );
          addedAssignments.push(...defaults);
          nextInventory = [
            ...locationInventory.filter((a) => a.locationId !== locationId),
            ...defaults,
          ];
        }

        const nextPlan: PlanSettings = {
          ...currentPlan,
          locationEquipment: deriveLocationEquipmentMap(nextInventory, customEquipment),
          customEquipmentByLocation: {
            ...(currentPlan.customEquipmentByLocation ?? {
              gym: [],
              hotel: [],
              home: [],
              no_equipment: [],
            }),
            [locationId]:
              locationId === 'no_equipment' ? ['Wall Support', 'Open Floor'] : [],
          },
          updatedAt: nowISO,
        };

        let nextWorkout: ActiveWorkout | null = null;
        if (currentPlan.activeLocation === locationId) {
          const recovery = computeRecoverySummary(history, nextPlan.workoutFormat);
          nextWorkout = generateAdaptiveWorkout({
            plan: nextPlan,
            recovery,
            progressions,
            locationInventory: nextInventory,
            customEquipment,
            variationSeed,
          });
        }

        set({
          locationInventory: nextInventory,
          plan: nextPlan,
          ...(nextWorkout ? { activeWorkout: nextWorkout } : {}),
          hasUserCustomizedPlan: true,
          toastMessage: `Reset ${LOCATION_META[locationId].label} equipment to defaults.`,
        });

        if (activeUid && locationId !== 'no_equipment') {
          runCloudWrite(async () => {
            for (const remId of removedIds) {
              await deleteInventoryAssignmentFromCloud(activeUid, locationId, remId);
            }
            for (const add of addedAssignments) {
              await saveInventoryAssignmentToCloud(activeUid, add);
            }
            await savePlanToCloud(activeUid, nextPlan);
            if (nextWorkout) await saveActiveWorkoutToCloud(activeUid, nextWorkout);
          });
        }
      },

      regenerateWorkout: (overrideFocus) => {
        const { plan, history, progressions, variationSeed, locationInventory, customEquipment, activeUid } =
          get();
        const nextSeed = overrideFocus ? variationSeed : variationSeed + 1;
        const recovery = computeRecoverySummary(history, plan.workoutFormat);
        const nextWorkout = generateAdaptiveWorkout({
          plan,
          recovery,
          progressions,
          locationInventory,
          customEquipment,
          overrideFocus,
          variationSeed: nextSeed,
        });
        set({
          variationSeed: nextSeed,
          activeWorkout: nextWorkout,
          toastMessage: overrideFocus
            ? `Generated ${overrideFocus} session for your setup.`
            : 'Refreshed today’s workout.',
        });
        if (activeUid) {
          runCloudWrite(() => saveActiveWorkoutToCloud(activeUid, nextWorkout));
        }
      },

      startWorkout: () => {
        const active = get().activeWorkout;
        if (active.startedAt) return;
        const nowISO = new Date().toISOString();
        const updated: ActiveWorkout = {
          ...active,
          startedAt: nowISO,
          updatedAt: nowISO,
        };
        set({ activeWorkout: updated });
        const uid = get().activeUid;
        if (uid) {
          runCloudWrite(() => saveActiveWorkoutToCloud(uid, updated));
        }
      },

      updateSetValues: (instanceId, setNumber, reps, weightLb) => {
        const active = get().activeWorkout;
        const nowISO = new Date().toISOString();
        const exercises = active.exercises.map((ex) => {
          if (ex.instanceId !== instanceId) return ex;
          return {
            ...ex,
            sets: ex.sets.map((s) =>
              s.setNumber === setNumber
                ? { ...s, actualReps: Math.max(0, reps), actualWeightLb: Math.max(0, weightLb) }
                : s,
            ),
          };
        });
        const updated: ActiveWorkout = { ...active, exercises, updatedAt: nowISO };
        set({ activeWorkout: updated });
      },

      logSet: (instanceId, setNumber, reps, weightLb) => {
        const active = get().activeWorkout;
        let allSetsCompleted = false;
        const nowISO = new Date().toISOString();

        const exercises = active.exercises.map((ex) => {
          if (ex.instanceId !== instanceId) return ex;
          const updatedSets = ex.sets.map((s) =>
            s.setNumber === setNumber
              ? {
                  ...s,
                  actualReps: Math.max(0, reps),
                  actualWeightLb: Math.max(0, weightLb),
                  completed: true,
                  completedAt: nowISO,
                }
              : s,
          );
          const propagatedSets = updatedSets.map((s) =>
            s.setNumber > setNumber && !s.completed
              ? { ...s, actualReps: Math.max(0, reps), actualWeightLb: Math.max(0, weightLb) }
              : s,
          );
          allSetsCompleted = propagatedSets.every((s) => s.completed);
          return { ...ex, sets: propagatedSets };
        });

        const updatedWorkout: ActiveWorkout = {
          ...active,
          startedAt: active.startedAt ?? nowISO,
          updatedAt: nowISO,
          exercises,
        };

        set({ activeWorkout: updatedWorkout });

        // Persist active workout optimistically without touching completed workouts or Recovery
        const uid = get().activeUid;
        if (uid) {
          runCloudWrite(() => saveActiveWorkoutToCloud(uid, updatedWorkout));
        }

        return { allSetsCompleted };
      },

      toggleSetCompleteQuick: (instanceId) => {
        const active = get().activeWorkout;
        const nowISO = new Date().toISOString();
        const exercises = active.exercises.map((ex) => {
          if (ex.instanceId !== instanceId) return ex;
          const allDone = ex.sets.every((s) => s.completed);
          const nextSets = ex.sets.map((s) => ({
            ...s,
            completed: !allDone,
            completedAt: !allDone ? nowISO : undefined,
          }));
          return { ...ex, sets: nextSets };
        });

        const updatedWorkout: ActiveWorkout = {
          ...active,
          startedAt: active.startedAt ?? nowISO,
          updatedAt: nowISO,
          exercises,
        };

        set({ activeWorkout: updatedWorkout });
        const uid = get().activeUid;
        if (uid) {
          runCloudWrite(() => saveActiveWorkoutToCloud(uid, updatedWorkout));
        }
      },

      submitExerciseEffort: (instanceId, effortRating) => {
        const { activeWorkout, progressions, history, plan, activeUid } = get();
        const target = activeWorkout.exercises.find((e) => e.instanceId === instanceId);
        if (!target) return;

        const nowISO = new Date().toISOString();
        const def = EXERCISE_MAP[target.exerciseId];
        const nextProgressions = { ...progressions };
        let nextNote = target.adaptationNote;

        if (def) {
          const recovery = computeRecoverySummary(history, plan.workoutFormat);
          const updated = computeProgressionFromEffort(def, target.sets, effortRating, recovery);
          nextProgressions[def.id] = updated;
          nextNote = updated.lastNote;
        }

        const exercises = activeWorkout.exercises.map((ex) =>
          ex.instanceId === instanceId
            ? { ...ex, effortRating, adaptationNote: nextNote }
            : ex,
        );

        const updatedWorkout: ActiveWorkout = {
          ...activeWorkout,
          exercises,
          updatedAt: nowISO,
        };

        set({
          activeWorkout: updatedWorkout,
          progressions: nextProgressions,
          toastMessage: `Effort ${effortRating}/10 saved — future targets updated.`,
        });

        if (activeUid) {
          runCloudWrite(async () => {
            await saveActiveWorkoutToCloud(activeUid, updatedWorkout);
            await saveProgressionsToCloud(activeUid, nextProgressions);
          });
        }
      },

      completeWorkout: (expectedWorkoutId) => {
        const {
          activeWorkout,
          history,
          plan,
          progressions,
          variationSeed,
          locationInventory,
          customEquipment,
          activeUid,
        } = get();

        // Guard against duplicate completion of the same workout (stale reference or double-tap)
        const targetId = expectedWorkoutId ?? activeWorkout.id;
        if (expectedWorkoutId && activeWorkout.id !== expectedWorkoutId) {
          return null;
        }
        if (history.some((w) => w.sourceWorkoutId === targetId || w.id === targetId)) {
          return null;
        }

        const now = new Date();
        const nowISO = now.toISOString();
        const completedExercises: CompletedWorkoutExercise[] = [];
        let totalVolumeLb = 0;
        const efforts: number[] = [];

        for (const ex of activeWorkout.exercises) {
          const doneSets = ex.sets.filter((s) => s.completed);
          if (doneSets.length === 0) continue; // Exclude skipped/uncompleted exercises

          const completedSets: CompletedSetRecord[] = doneSets.map((s) => ({
            setNumber: s.setNumber,
            actualReps: s.actualReps,
            actualWeightLb: s.actualWeightLb,
            completed: true,
            completedAt: s.completedAt ?? nowISO,
          }));

          const totalReps = completedSets.reduce((sum, s) => sum + s.actualReps, 0);
          const topWeightLb = completedSets.reduce((max, s) => Math.max(max, s.actualWeightLb), 0);
          const volumeLb =
            ex.trackingType === 'weight_reps'
              ? completedSets.reduce((sum, s) => sum + s.actualReps * s.actualWeightLb, 0)
              : 0;

          totalVolumeLb += volumeLb;
          if (ex.effortRating !== null) efforts.push(ex.effortRating);

          completedExercises.push({
            exerciseId: ex.exerciseId,
            name: ex.name,
            trackingType: ex.trackingType,
            setsCompleted: completedSets.length,
            totalReps,
            topWeightLb,
            volumeLb,
            effortRating: ex.effortRating,
            completedSets,
          });
        }

        if (completedExercises.length === 0) {
          set({ toastMessage: 'Log at least one set before finishing your workout.' });
          return null;
        }

        const elapsedMinutes = activeWorkout.startedAt
          ? Math.max(
              15,
              Math.round((now.getTime() - new Date(activeWorkout.startedAt).getTime()) / 60000),
            )
          : activeWorkout.estimatedMinutes;

        const durationMinutes = elapsedMinutes < 18 ? activeWorkout.estimatedMinutes : elapsedMinutes;

        const completed: CompletedWorkout = {
          id: activeWorkout.id,
          sourceWorkoutId: activeWorkout.id,
          title: activeWorkout.title,
          completedAt: nowISO,
          dateISO: getLocalDateISO(now),
          durationMinutes,
          totalVolumeLb: Math.round(totalVolumeLb),
          exerciseCount: completedExercises.length,
          locationId: activeWorkout.locationId,
          averageEffort:
            efforts.length > 0
              ? Math.round((efforts.reduce((a, b) => a + b, 0) / efforts.length) * 10) / 10
              : null,
          exercises: completedExercises,
        };

        const nextHistory = [completed, ...history];
        const nextSeed = variationSeed + 1;
        const nextRecovery = computeRecoverySummary(nextHistory, plan.workoutFormat, now);
        const derivedSnapshot = buildDerivedRecoverySnapshot(nextRecovery, completed.id, nowISO);
        const nextWorkout = generateAdaptiveWorkout({
          plan,
          recovery: nextRecovery,
          progressions,
          locationInventory,
          customEquipment,
          variationSeed: nextSeed,
          now,
        });

        set({
          history: nextHistory,
          activeWorkout: nextWorkout,
          variationSeed: nextSeed,
          toastMessage: `${completed.title} completed — muscle recovery updated.`,
        });

        if (activeUid) {
          runCloudWrite(() =>
            commitCompletedWorkoutBatch({
              uid: activeUid,
              completedWorkout: completed,
              recoverySnapshot: derivedSnapshot,
              progressions,
              nextActiveWorkout: nextWorkout,
            }),
          );
        }

        return completed;
      },

      openRestTimer: (seconds, exerciseName, autoStart = false) => {
        const current = get().restTimer;
        if (seconds && (!current.isRunning || autoStart)) {
          const now = Date.now();
          set({
            restTimer: {
              isOpen: true,
              isRunning: autoStart,
              totalSeconds: seconds,
              remainingSeconds: seconds,
              endTimestamp: autoStart ? now + seconds * 1000 : null,
              exerciseName: exerciseName ?? current.exerciseName,
            },
          });
        } else {
          set({
            restTimer: {
              ...current,
              isOpen: true,
              exerciseName: exerciseName ?? current.exerciseName,
            },
          });
        }
      },

      closeRestTimer: () => {
        set({ restTimer: { ...get().restTimer, isOpen: false } });
      },

      startRestTimer: (seconds) => {
        const current = get().restTimer;
        const target =
          seconds ?? (current.remainingSeconds > 0 ? current.remainingSeconds : current.totalSeconds);
        const total = seconds ?? current.totalSeconds;
        set({
          restTimer: {
            ...current,
            isRunning: true,
            totalSeconds: total,
            remainingSeconds: target,
            endTimestamp: Date.now() + target * 1000,
          },
        });
      },

      pauseRestTimer: () => {
        const current = get().restTimer;
        const remaining = current.endTimestamp
          ? Math.max(0, Math.ceil((current.endTimestamp - Date.now()) / 1000))
          : current.remainingSeconds;
        set({
          restTimer: {
            ...current,
            isRunning: false,
            remainingSeconds: remaining,
            endTimestamp: null,
          },
        });
      },

      resetRestTimer: () => {
        const current = get().restTimer;
        set({
          restTimer: {
            ...current,
            isRunning: false,
            remainingSeconds: current.totalSeconds,
            endTimestamp: null,
          },
        });
      },

      adjustRestTimer: (deltaSeconds) => {
        const current = get().restTimer;
        const nextRemaining = Math.max(10, Math.min(600, current.remainingSeconds + deltaSeconds));
        const nextTotal = Math.max(
          nextRemaining,
          current.totalSeconds + (current.isRunning ? 0 : deltaSeconds),
        );
        set({
          restTimer: {
            ...current,
            totalSeconds: Math.max(15, nextTotal),
            remainingSeconds: nextRemaining,
            endTimestamp: current.isRunning ? Date.now() + nextRemaining * 1000 : null,
          },
        });
      },

      tickRestTimer: () => {
        const current = get().restTimer;
        if (!current.isRunning || !current.endTimestamp) return false;
        const remaining = Math.max(0, Math.ceil((current.endTimestamp - Date.now()) / 1000));
        if (remaining <= 0) {
          set({
            restTimer: {
              ...current,
              isRunning: false,
              remainingSeconds: 0,
              endTimestamp: null,
            },
          });
          return true;
        }
        if (remaining !== current.remainingSeconds) {
          set({
            restTimer: {
              ...current,
              remainingSeconds: remaining,
            },
          });
        }
        return false;
      },

      openPlateCalc: (initialWeightLb) => {
        set({
          plateCalcOpen: true,
          plateCalcWeightLb:
            typeof initialWeightLb === 'number' && initialWeightLb > 0
              ? initialWeightLb
              : get().plateCalcWeightLb,
        });
      },

      closePlateCalc: () => set({ plateCalcOpen: false }),

      setPlateCalcWeight: (weightLb) =>
        set({ plateCalcWeightLb: Math.max(0, Math.min(1000, weightLb)) }),

      showToast: (message) => set({ toastMessage: message }),
      clearToast: () => set({ toastMessage: null }),

      resetDemoData: () => {
        const fresh = createInitialState();
        set({
          plan: fresh.plan,
          history: fresh.history,
          progressions: fresh.progressions,
          activeWorkout: fresh.activeWorkout,
          locationInventory: fresh.locationInventory,
          customEquipment: fresh.customEquipment,
          variationSeed: 0,
          hasUserCustomizedPlan: false,
          toastMessage: 'Reset to fresh sample training profile.',
        });
      },
    }),
    {
      name: 'workout-wise-store-v1',
      partialize: (state) => ({
        plan: state.plan,
        history: state.history,
        progressions: state.progressions,
        activeWorkout: state.activeWorkout,
        locationInventory: state.locationInventory,
        customEquipment: state.customEquipment,
        variationSeed: state.variationSeed,
        hasUserCustomizedPlan: state.hasUserCustomizedPlan,
      }),
    },
  ),
);
