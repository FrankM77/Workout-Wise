import { useEffect } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { formatDurationCompact } from '@/utils/dateUtils';
import { playRestCompleteTone, triggerHaptic } from '@/utils/haptics';

const PRESETS = [60, 90, 120, 180] as const;

/**
 * Background ticker keeps countdown accurate even while modal is closed.
 */
export function RestTimerController() {
  const isRunning = useWorkoutStore((s) => s.restTimer.isRunning);
  const tickRestTimer = useWorkoutStore((s) => s.tickRestTimer);
  const showToast = useWorkoutStore((s) => s.showToast);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      const finished = tickRestTimer();
      if (finished) {
        triggerHaptic('success');
        playRestCompleteTone();
        showToast('Rest complete — ready for your next set.');
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [isRunning, tickRestTimer, showToast]);

  return null;
}

export function RestTimerModal() {
  const restTimer = useWorkoutStore((s) => s.restTimer);
  const closeRestTimer = useWorkoutStore((s) => s.closeRestTimer);
  const startRestTimer = useWorkoutStore((s) => s.startRestTimer);
  const pauseRestTimer = useWorkoutStore((s) => s.pauseRestTimer);
  const resetRestTimer = useWorkoutStore((s) => s.resetRestTimer);
  const adjustRestTimer = useWorkoutStore((s) => s.adjustRestTimer);

  const progress =
    restTimer.totalSeconds > 0
      ? Math.max(0, Math.min(1, restTimer.remainingSeconds / restTimer.totalSeconds))
      : 0;

  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <BottomSheet
      isOpen={restTimer.isOpen}
      onClose={closeRestTimer}
      title="Rest Timer"
      subtitle={restTimer.exerciseName ? `Between sets · ${restTimer.exerciseName}` : 'Stay calm and recover between sets'}
    >
      <div className="flex flex-col items-center space-y-5">
        {/* Circular Progress Ring */}
        <div className="relative flex h-48 w-48 items-center justify-center">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 196 196" aria-hidden="true">
            <circle
              cx="98"
              cy="98"
              r={radius}
              stroke="var(--color-ring-track)"
              strokeWidth="10"
              fill="none"
            />
            <circle
              cx="98"
              cy="98"
              r={radius}
              stroke={
                restTimer.remainingSeconds === 0
                  ? 'var(--color-accent-warm)'
                  : 'var(--color-accent-primary)'
              }
              strokeWidth="10"
              strokeLinecap="round"
              fill="none"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-300"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span
              className="text-[42px] font-bold tracking-tight text-white tabular-nums"
              aria-live="off"
            >
              {formatDurationCompact(restTimer.remainingSeconds)}
            </span>
            <span className="text-xs text-lavender mt-0.5">
              {restTimer.isRunning
                ? 'Resting...'
                : restTimer.remainingSeconds === 0
                  ? 'Ready'
                  : 'Paused'}
            </span>
          </div>
        </div>

        {/* -15s / +15s Quick Adjust */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              adjustRestTimer(-15);
            }}
            className="min-h-[42px] rounded-full border border-white/10 bg-surface-subtle px-4 text-sm font-medium text-lavender-bright hover:text-white active:scale-95 transition"
          >
            -15s
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              adjustRestTimer(15);
            }}
            className="min-h-[42px] rounded-full border border-white/10 bg-surface-subtle px-4 text-sm font-medium text-lavender-bright hover:text-white active:scale-95 transition"
          >
            +15s
          </button>
        </div>

        {/* Presets */}
        <div className="grid grid-cols-4 gap-2 w-full">
          {PRESETS.map((sec) => {
            const isSelected = restTimer.totalSeconds === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  startRestTimer(sec);
                }}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                  isSelected
                    ? 'border-coral bg-coral-muted text-white'
                    : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
                }`}
              >
                {formatDurationCompact(sec)}
              </button>
            );
          })}
        </div>

        {/* Play / Pause & Reset */}
        <div className="flex items-center gap-3 w-full">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              resetRestTimer();
            }}
            aria-label="Reset timer"
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full border border-white/10 bg-surface-subtle text-lavender-bright hover:text-white active:scale-95 transition"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('medium');
              if (restTimer.isRunning) {
                pauseRestTimer();
              } else {
                startRestTimer();
              }
            }}
            className="flex flex-1 min-h-[52px] items-center justify-center gap-2 rounded-full bg-coral text-[15px] font-semibold text-white shadow-coral hover:bg-coral-hover active:scale-[0.99] transition"
          >
            {restTimer.isRunning ? (
              <>
                <Pause className="h-4.5 w-4.5 fill-current" aria-hidden="true" />
                <span>Pause Timer</span>
              </>
            ) : (
              <>
                <Play className="h-4.5 w-4.5 fill-current" aria-hidden="true" />
                <span>Start Timer</span>
              </>
            )}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
