import type { SyncStatus } from '@/models/types';
import type { AuthUserSummary } from '@/stores/authStore';

export type SyncDisplayTone = 'neutral' | 'synced' | 'syncing' | 'warning' | 'error';

export interface SyncStatusDisplayInput {
  user: AuthUserSummary | null;
  isOnline: boolean;
  syncStatus: SyncStatus;
  pendingWriteCount: number;
  firebaseAvailable?: boolean;
  usingEmulators?: boolean;
}

export interface SyncStatusDisplay {
  title: string;
  subtitle: string;
  badgeLabel: string;
  tone: SyncDisplayTone;
}

/**
 * Pure presentation mapper derived directly from the existing auth/sync store.
 * Keeps PlanView and SyncStatusBadge consistent without introducing a second source of truth.
 */
export function getSyncStatusDisplay({
  user,
  isOnline,
  syncStatus,
  pendingWriteCount,
  firebaseAvailable = false,
  usingEmulators = false,
}: SyncStatusDisplayInput): SyncStatusDisplay {
  if (!user) {
    if (!isOnline) {
      return {
        title: 'Offline · Local Only',
        subtitle: 'You are offline. Changes remain saved on this device.',
        badgeLabel: 'Offline',
        tone: 'warning',
      };
    }

    const subtitle = firebaseAvailable
      ? `Saved on this device. Optional Google sign-in for cloud sync${usingEmulators ? ' (Emulator)' : ''}.`
      : 'Saved on this device.';

    return {
      title: 'Local Only',
      subtitle,
      badgeLabel: 'Local',
      tone: 'neutral',
    };
  }

  const title = user.displayName || user.email || 'Signed in';
  const emuSuffix = usingEmulators ? ' · Emulator' : '';

  if (syncStatus === 'auth_paused') {
    return {
      title,
      subtitle: `Cloud sync paused — local training remains available.${emuSuffix}`,
      badgeLabel: 'Sync paused',
      tone: 'warning',
    };
  }

  if (syncStatus === 'error') {
    return {
      title,
      subtitle: `Cloud sync issue — changes stay saved on this device.${emuSuffix}`,
      badgeLabel: 'Sync issue',
      tone: 'error',
    };
  }

  if (!isOnline || syncStatus === 'offline_pending') {
    const queueSuffix = pendingWriteCount > 0 ? ` (${pendingWriteCount})` : '';
    return {
      title,
      subtitle: `Offline · changes queued${queueSuffix}${emuSuffix}`,
      badgeLabel: pendingWriteCount > 0 ? `Offline (${pendingWriteCount})` : 'Offline',
      tone: 'warning',
    };
  }

  if (syncStatus === 'syncing' || pendingWriteCount > 0) {
    const pendingSuffix = pendingWriteCount > 0 ? ` (${pendingWriteCount} pending)` : '';
    return {
      title,
      subtitle: `Syncing${pendingSuffix}${emuSuffix}`,
      badgeLabel: 'Syncing',
      tone: 'syncing',
    };
  }

  if (syncStatus === 'synced') {
    return {
      title,
      subtitle: `Cloud sync: synced${emuSuffix}`,
      badgeLabel: 'Synced',
      tone: 'synced',
    };
  }

  return {
    title,
    subtitle: `Syncing${emuSuffix}`,
    badgeLabel: 'Syncing',
    tone: 'syncing',
  };
}
