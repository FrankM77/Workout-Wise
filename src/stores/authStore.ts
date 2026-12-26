import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { create } from 'zustand';
import { getFirebaseAuth, isFirebaseConfigured, isUsingEmulators } from '@/firebase';
import type { SyncStatus } from '@/models/types';

export interface AuthUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

interface AuthStoreState {
  user: AuthUserSummary | null;
  isInitialized: boolean;
  isSigningIn: boolean;
  isOnline: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;
  pendingWriteCount: number;
  firebaseAvailable: boolean;
  usingEmulators: boolean;

  initializeAuth: (callbacks: {
    onSignedIn: (user: AuthUserSummary) => void;
    onSignedOut: () => void;
  }) => () => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  setSyncStatus: (status: SyncStatus, error?: string | null) => void;
  markSyncedNow: () => void;
  incrementPendingWrites: () => void;
  decrementPendingWrites: () => void;
}

function toSummary(user: User): AuthUserSummary {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
  };
}

export const useAuthStore = create<AuthStoreState>()((set, get) => ({
  user: null,
  isInitialized: !isFirebaseConfigured,
  isSigningIn: false,
  isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  syncStatus: 'local_only',
  lastSyncedAt: null,
  syncError: null,
  pendingWriteCount: 0,
  firebaseAvailable: isFirebaseConfigured,
  usingEmulators: isUsingEmulators,

  initializeAuth: ({ onSignedIn, onSignedOut }) => {
    const handleOnline = () => {
      const hasUser = Boolean(get().user);
      set({
        isOnline: true,
        syncStatus: hasUser ? 'syncing' : 'local_only',
      });
    };
    const handleOffline = () => {
      const hasUser = Boolean(get().user);
      set({
        isOnline: false,
        syncStatus: hasUser ? 'offline_pending' : 'local_only',
      });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }

    const auth = getFirebaseAuth();
    if (!auth) {
      set({ isInitialized: true, syncStatus: 'local_only' });
      return () => {
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', handleOnline);
          window.removeEventListener('offline', handleOffline);
        }
      };
    }

    let previousUid: string | null = null;
    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        const summary = toSummary(firebaseUser);
        const changedAccount = previousUid !== summary.uid;
        previousUid = summary.uid;
        set({
          user: summary,
          isInitialized: true,
          syncError: null,
          syncStatus: get().isOnline ? 'syncing' : 'offline_pending',
        });
        if (changedAccount) {
          onSignedIn(summary);
        }
      } else {
        const wasSignedIn = previousUid !== null;
        previousUid = null;
        set({
          user: null,
          isInitialized: true,
          syncStatus: 'local_only',
          syncError: null,
          pendingWriteCount: 0,
        });
        if (wasSignedIn) {
          onSignedOut();
        }
      }
    });

    return () => {
      unsubAuth();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  },

  signInWithGoogle: async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      set({
        syncStatus: 'error',
        syncError: 'Firebase is not configured. Copy .env.example to .env to enable sync.',
      });
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      set({
        syncStatus: 'auth_paused',
        syncError: 'You are offline. Keep training locally and sign in once you reconnect.',
      });
      return;
    }

    set({ isSigningIn: true, syncError: null });
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        set({ isSigningIn: false });
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to sign in with Google right now.';
      set({
        syncStatus: code.includes('network') ? 'auth_paused' : 'error',
        syncError: message,
      });
    } finally {
      set({ isSigningIn: false });
    }
  },

  signOutUser: async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      await signOut(auth);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to sign out.';
      set({ syncStatus: 'error', syncError: message });
    }
  },

  setSyncStatus: (status, error = null) =>
    set({
      syncStatus: status,
      syncError: error,
    }),

  markSyncedNow: () =>
    set((state) => ({
      syncStatus: state.isOnline ? 'synced' : 'offline_pending',
      lastSyncedAt: new Date().toISOString(),
      syncError: null,
    })),

  incrementPendingWrites: () =>
    set((state) => ({
      pendingWriteCount: state.pendingWriteCount + 1,
      syncStatus: state.isOnline ? 'syncing' : 'offline_pending',
    })),

  decrementPendingWrites: () =>
    set((state) => {
      const next = Math.max(0, state.pendingWriteCount - 1);
      return {
        pendingWriteCount: next,
        syncStatus:
          next > 0
            ? state.isOnline
              ? 'syncing'
              : 'offline_pending'
            : state.isOnline
              ? 'synced'
              : 'offline_pending',
      };
    }),
}));
