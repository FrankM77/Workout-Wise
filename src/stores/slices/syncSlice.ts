import type { Unsubscribe } from 'firebase/firestore';
import {
  createDefaultInventoryAssignments,
  formatResistanceConfig,
  getDefaultResistanceConfig,
  makeAssignmentId,
} from '@/data/equipmentCatalog';
import { DEFAULT_LOCATION_EQUIPMENT, LOCATION_META } from '@/data/metadata';
import { DEFAULT_PLAN_SETTINGS } from '@/data/sampleData';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { generateAdaptiveWorkout } from '@/engine/workoutGenerator';
import { shouldAcceptRemoteUpdate } from '@/mappers/firestoreMappers';
import type {
  ActiveWorkout,
  CustomEquipmentItem,
  LocationInventoryAssignment,
  PlanSettings,
} from '@/models/types';
import {
  deleteCustomEquipmentFromCloud,
  deleteCustomEquipmentPhoto,
  deleteInventoryAssignmentFromCloud,
  loadOlderWorkoutsPage,
  saveActiveWorkoutToCloud,
  saveCustomEquipmentToCloud,
  saveInventoryAssignmentToCloud,
  savePlanToCloud,
  subscribeToUserWorkspace,
  uploadCustomEquipmentPhoto,
} from '@/services/workoutSyncService';
import { useAuthStore } from '@/stores/authStore';
import {
  createInitialState,
  dataUrlToImageFile,
  deriveLocationEquipmentMap,
  getDailyReadinessForDate,
  runCloudWrite,
  safeReadGuestBackup,
  safeWriteGuestBackup,
} from '@/stores/slices/storeHelpers';
import type {
  InitialStoreSeed,
  MutableLocationId,
  SyncSlice,
  WorkoutSliceCreator,
  WorkoutStoreState,
} from '@/stores/slices/types';

let activeCloudUnsub: Unsubscribe | null = null;
let isFlushingPendingPhotos = false;

export function createSyncSlice(initial: InitialStoreSeed): WorkoutSliceCreator<SyncSlice> {
  return (set, get) => ({
    plan: initial.plan,
    locationInventory: initial.locationInventory,
    customEquipment: initial.customEquipment,
    hasUserCustomizedPlan: false,

    activeUid: null,
    hasMoreHistory: false,
    isLoadingMoreHistory: false,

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
          dailyReadinessByDate: current.dailyReadinessByDate,
          focusOverride: current.focusOverride,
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

      const todayRating = getDailyReadinessForDate(current.dailyReadinessByDate);
      const cleanRecovery = computeRecoverySummary(
        [],
        preservedPlan.workoutFormat,
        new Date(),
        todayRating,
      );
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
        focusOverride: null,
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
            set((state) => ({
              activeWorkout: remoteWorkout,
              // Clear stale local focusOverride if a newer remote session replaced the active workout
              focusOverride: remoteWorkout.id !== localWorkout.id ? null : state.focusOverride,
            }));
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
          dailyReadinessByDate: backup.dailyReadinessByDate ?? {},
          focusOverride: backup.focusOverride ?? null,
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
          dailyReadinessByDate: {},
          focusOverride: null,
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
      const {
        history,
        progressions,
        variationSeed,
        locationInventory,
        customEquipment,
        dailyReadinessByDate,
        activeUid,
      } = get();
      const recovery = computeRecoverySummary(
        history,
        nextPlan.workoutFormat,
        new Date(),
        getDailyReadinessForDate(dailyReadinessByDate),
      );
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
        ...(patch.workoutFormat ? { focusOverride: null } : {}),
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
      const {
        history,
        progressions,
        variationSeed,
        locationInventory,
        customEquipment,
        dailyReadinessByDate,
        activeUid,
      } = get();
      const recovery = computeRecoverySummary(
        history,
        nextPlan.workoutFormat,
        new Date(),
        getDailyReadinessForDate(dailyReadinessByDate),
      );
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
      const {
        locationInventory,
        customEquipment,
        plan,
        history,
        progressions,
        variationSeed,
        activeUid,
      } = get();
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
        const recovery = computeRecoverySummary(
          history,
          nextPlan.workoutFormat,
          new Date(),
          getDailyReadinessForDate(get().dailyReadinessByDate),
        );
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
      const {
        locationInventory,
        customEquipment,
        plan,
        history,
        progressions,
        variationSeed,
        activeUid,
      } = get();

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
        const recovery = computeRecoverySummary(
          history,
          nextPlan.workoutFormat,
          new Date(),
          getDailyReadinessForDate(get().dailyReadinessByDate),
        );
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
        const nextResistance =
          resistanceConfig !== undefined ? resistanceConfig : a.resistanceConfig;
        const nextNote =
          configNote.trim() || formatResistanceConfig(nextResistance) || undefined;
        updated = {
          ...a,
          configNote: nextNote,
          ...(nextResistance
            ? { resistanceConfig: nextResistance }
            : { resistanceConfig: undefined }),
          updatedAt: nowISO,
        };
        return updated;
      });
      if (!updated) return;

      const savedAssignment: LocationInventoryAssignment = updated;
      let nextWorkout: ActiveWorkout | null = null;
      if (plan.activeLocation === savedAssignment.locationId) {
        const recovery = computeRecoverySummary(
          history,
          plan.workoutFormat,
          new Date(),
          getDailyReadinessForDate(get().dailyReadinessByDate),
        );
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
      const {
        customEquipment,
        locationInventory,
        plan,
        history,
        progressions,
        variationSeed,
        activeUid,
      } = get();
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

      const recovery = computeRecoverySummary(
        history,
        nextPlan.workoutFormat,
        new Date(),
        getDailyReadinessForDate(get().dailyReadinessByDate),
      );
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
      const {
        customEquipment,
        locationInventory,
        plan,
        history,
        progressions,
        variationSeed,
        activeUid,
      } = get();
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

      const recovery = computeRecoverySummary(
        history,
        nextPlan.workoutFormat,
        new Date(),
        getDailyReadinessForDate(get().dailyReadinessByDate),
      );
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
      const {
        locationInventory,
        customEquipment,
        history,
        progressions,
        variationSeed,
        activeUid,
      } = get();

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
          [locationId]: locationId === 'no_equipment' ? ['Wall Support', 'Open Floor'] : [],
        },
        updatedAt: nowISO,
      };

      let nextWorkout: ActiveWorkout | null = null;
      if (currentPlan.activeLocation === locationId) {
        const recovery = computeRecoverySummary(
          history,
          nextPlan.workoutFormat,
          new Date(),
          getDailyReadinessForDate(get().dailyReadinessByDate),
        );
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

    restoreBackup: (payload) => {
      const { activeUid } = get();
      const now = new Date();
      const nowISO = now.toISOString();

      const restoredInventory = payload.data.equipmentInventory;
      const restoredCustom = payload.data.customEquipment;
      const restoredHistory = payload.data.completedWorkouts;
      const restoredProgressions = payload.data.progressions;
      const restoredReadinessByDate = payload.data.dailyReadinessByDate ?? {};

      // Keep plan.locationEquipment consistent with restored inventory & custom equipment
      const derivedLocationEquipment =
        restoredInventory.length > 0
          ? deriveLocationEquipmentMap(restoredInventory, restoredCustom)
          : payload.data.plan.locationEquipment;

      const restoredPlan: PlanSettings = {
        ...payload.data.plan,
        locationEquipment: derivedLocationEquipment,
        updatedAt: payload.data.plan.updatedAt ?? nowISO,
      };

      // Immediately recompute 168h recovery from restored completedWorkouts rather than trusting stale derived data
      const recomputedRecovery = computeRecoverySummary(
        restoredHistory,
        restoredPlan.workoutFormat,
        now,
        getDailyReadinessForDate(restoredReadinessByDate, now),
      );

      const restoredFocusOverride = payload.data.focusOverride ?? null;

      const restoredActiveWorkout =
        payload.data.activeWorkout ??
        generateAdaptiveWorkout({
          plan: restoredPlan,
          recovery: recomputedRecovery,
          progressions: restoredProgressions,
          locationInventory: restoredInventory,
          customEquipment: restoredCustom,
          overrideFocus: restoredFocusOverride ?? undefined,
          now,
        });

      // Local-only restore: intentionally does NOT silently overwrite Firestore when signed in
      set({
        plan: restoredPlan,
        locationInventory: restoredInventory,
        customEquipment: restoredCustom,
        progressions: restoredProgressions,
        activeWorkout: restoredActiveWorkout,
        history: restoredHistory,
        dailyReadinessByDate: restoredReadinessByDate,
        focusOverride: restoredFocusOverride,
        hasMoreHistory: false,
        hasUserCustomizedPlan: true,
        toastMessage: activeUid
          ? 'Backup restored locally on this device (cloud data unchanged).'
          : 'Backup restored to this device.',
      });

      return recomputedRecovery;
    },

    resetDemoData: () => {
      const fresh = createInitialState();
      set({
        plan: fresh.plan,
        history: fresh.history,
        progressions: fresh.progressions,
        activeWorkout: fresh.activeWorkout,
        locationInventory: fresh.locationInventory,
        customEquipment: fresh.customEquipment,
        dailyReadinessByDate: {},
        focusOverride: null,
        variationSeed: 0,
        hasUserCustomizedPlan: false,
        toastMessage: 'Reset to fresh sample training profile.',
      });
    },
  });
}
