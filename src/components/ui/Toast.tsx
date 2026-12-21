import { useEffect } from 'react';
import { Sparkles } from 'lucide-react';
import { useWorkoutStore } from '@/stores/useWorkoutStore';

export function Toast() {
  const message = useWorkoutStore((s) => s.toastMessage);
  const clearToast = useWorkoutStore((s) => s.clearToast);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(clearToast, 3200);
    return () => window.clearTimeout(timer);
  }, [message, clearToast]);

  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 w-[calc(100%-2rem)] max-w-md pointer-events-none"
    >
      <div className="pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-white/10 bg-surface-elevated/95 px-4 py-3 shadow-card backdrop-blur-md">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sun-soft text-sun">
          <Sparkles className="h-3.5 w-3.5" />
        </span>
        <p className="text-[13px] font-medium leading-snug text-white">{message}</p>
      </div>
    </div>
  );
}
