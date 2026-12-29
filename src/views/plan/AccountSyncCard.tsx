import { Cloud, CloudOff, Loader2, LogIn, LogOut, ShieldAlert } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import type { SyncStatus } from '@/models/types';
import type { AuthUserSummary } from '@/stores/authStore';
import { triggerHaptic } from '@/utils/haptics';
import type { SyncStatusDisplay } from '@/utils/syncStatusDisplay';

interface AccountSyncCardProps {
  authUser: AuthUserSummary | null;
  isSigningIn: boolean;
  firebaseAvailable: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  syncDisplay: SyncStatusDisplay;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AccountSyncCard({
  authUser,
  isSigningIn,
  firebaseAvailable,
  syncStatus,
  syncError,
  syncDisplay,
  onSignIn,
  onSignOut,
}: AccountSyncCardProps) {
  return (
    <Card
      as="section"
      aria-label="Account and cloud sync"
      className="rounded-card-compact"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-input ${
              syncDisplay.tone === 'synced'
                ? 'bg-readiness-fresh/15 text-readiness-fresh'
                : syncDisplay.tone === 'syncing'
                  ? 'bg-sun-soft text-sun'
                  : syncDisplay.tone === 'warning'
                    ? 'bg-surface-warm text-sun'
                    : syncDisplay.tone === 'error'
                      ? 'bg-coral-muted text-coral'
                      : 'bg-surface-elevated text-lavender'
            }`}
          >
            {syncDisplay.tone === 'synced' ? (
              <Cloud className="h-5 w-5" aria-hidden="true" />
            ) : syncDisplay.tone === 'syncing' ? (
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            ) : syncDisplay.tone === 'error' || syncStatus === 'auth_paused' ? (
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            ) : (
              <CloudOff className="h-5 w-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-white truncate">
              {syncDisplay.title}
            </p>
            <p className="text-xs text-lavender leading-snug">
              {syncDisplay.subtitle}
            </p>
          </div>
        </div>

        {authUser ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              triggerHaptic('light');
              void onSignOut();
            }}
            className="min-h-[40px] px-4"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            disabled={isSigningIn || !firebaseAvailable}
            onClick={() => {
              triggerHaptic('light');
              void onSignIn();
            }}
            className="min-h-[40px] px-4"
          >
            <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </Button>
        )}
      </div>

      {syncError && (
        <p className="mt-2.5 text-xs text-sun leading-snug" role="status">
          {syncError}
        </p>
      )}
    </Card>
  );
}
