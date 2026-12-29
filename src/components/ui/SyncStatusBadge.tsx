import { Cloud, CloudOff, Loader2, ShieldAlert } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { getSyncStatusDisplay } from '@/utils/syncStatusDisplay';

interface SyncStatusBadgeProps {
  onClick?: () => void;
}

export function SyncStatusBadge({ onClick }: SyncStatusBadgeProps) {
  const user = useAuthStore((s) => s.user);
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const isOnline = useAuthStore((s) => s.isOnline);
  const pendingWriteCount = useAuthStore((s) => s.pendingWriteCount);

  const display = getSyncStatusDisplay({
    user,
    isOnline,
    syncStatus,
    pendingWriteCount,
  });

  let tone = 'text-lavender border-white/[0.08] bg-surface';
  let icon = <CloudOff className="h-3.5 w-3.5 text-lavender" aria-hidden="true" />;

  if (display.tone === 'synced') {
    tone = 'text-lavender-bright border-white/[0.08] bg-surface';
    icon = <Cloud className="h-3.5 w-3.5 text-readiness-fresh" aria-hidden="true" />;
  } else if (display.tone === 'syncing') {
    tone = 'text-white border-white/15 bg-surface';
    icon = <Loader2 className="h-3.5 w-3.5 text-sun animate-spin" aria-hidden="true" />;
  } else if (display.tone === 'warning') {
    tone = 'text-sun border-sun/25 bg-surface-warm';
    icon =
      syncStatus === 'auth_paused' ? (
        <ShieldAlert className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
      ) : (
        <CloudOff className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
      );
  } else if (display.tone === 'error') {
    tone = 'text-coral border-coral/35 bg-coral-muted';
    icon = <ShieldAlert className="h-3.5 w-3.5 text-coral" aria-hidden="true" />;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Sync status: ${display.badgeLabel}. Open Plan account settings.`}
      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition hover:border-white/25 ${tone}`}
    >
      {icon}
      <span className="hidden sm:inline">{display.badgeLabel}</span>
    </button>
  );
}
