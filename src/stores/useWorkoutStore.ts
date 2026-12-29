import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createProgressionSlice } from '@/stores/slices/progressionSlice';
import { createRecoverySlice } from '@/stores/slices/recoverySlice';
import { createSessionSlice } from '@/stores/slices/sessionSlice';
import { createInitialState } from '@/stores/slices/storeHelpers';
import { createSyncSlice } from '@/stores/slices/syncSlice';
import type { WorkoutStoreState } from '@/stores/slices/types';

export type {
  GuestBackupSnapshot,
  MutableLocationId,
  PhotoUploaderFn,
  ProgressionSlice,
  RecoverySlice,
  SessionSlice,
  SyncSlice,
  WorkoutStoreState,
} from '@/stores/slices/types';

const initial = createInitialState();

export const useWorkoutStore = create<WorkoutStoreState>()(
  persist(
    (...args) => ({
      ...createSessionSlice(initial)(...args),
      ...createRecoverySlice()(...args),
      ...createProgressionSlice(initial)(...args),
      ...createSyncSlice(initial)(...args),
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
        dailyReadinessByDate: state.dailyReadinessByDate,
        focusOverride: state.focusOverride,
        variationSeed: state.variationSeed,
        hasUserCustomizedPlan: state.hasUserCustomizedPlan,
      }),
    },
  ),
);
