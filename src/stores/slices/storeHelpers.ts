import {
  createDefaultInventoryAssignments,
  resolveEffectiveEquipmentForLocation,
} from '@/data/equipmentCatalog';
import { DEFAULT_LOCATION_EQUIPMENT } from '@/data/metadata';
import {
  createSampleHistory,
  createSampleProgressions,
  DEFAULT_PLAN_SETTINGS,
} from '@/data/sampleData';
import { computeRecoverySummary } from '@/engine/recoveryEngine';
import { generateAdaptiveWorkout } from '@/engine/workoutGenerator';
import type {
  CustomEquipmentItem,
  DailyReadinessRating,
  EquipmentId,
  LocationId,
  LocationInventoryAssignment,
  PlanSettings,
  RestTimerState,
} from '@/models/types';
import { useAuthStore } from '@/stores/authStore';
import type { GuestBackupSnapshot, InitialStoreSeed } from '@/stores/slices/types';
import { getLocalDateISO } from '@/utils/dateUtils';

const GUEST_BACKUP_KEY = 'workout-wise-guest-backup-v1';

export const DEFAULT_REST_TIMER: RestTimerState = {
  isOpen: false,
  isRunning: false,
  totalSeconds: 90,
  remainingSeconds: 90,
  endTimestamp: null,
};

export function getDailyReadinessForDate(
  byDate: Record<string, DailyReadinessRating> | undefined,
  now: Date = new Date(),
): DailyReadinessRating | undefined {
  return byDate?.[getLocalDateISO(now)];
}

export function dataUrlToImageFile(dataUrl: string, equipmentId: string): File {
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

export function safeReadGuestBackup(): GuestBackupSnapshot | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(GUEST_BACKUP_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GuestBackupSnapshot;
  } catch {
    return null;
  }
}

export function safeWriteGuestBackup(snapshot: GuestBackupSnapshot): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(GUEST_BACKUP_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / unavailable errors in tests
  }
}

export function deriveLocationEquipmentMap(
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

export function runCloudWrite(task: () => Promise<void>): void {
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

export function createInitialState(): InitialStoreSeed {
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
