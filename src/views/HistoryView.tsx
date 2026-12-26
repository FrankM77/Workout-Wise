import { useState } from 'react';
import { Check, ChevronRight, MapPin } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { LOCATION_META } from '@/data/metadata';
import { useWeeklyProgress } from '@/hooks/useWeeklyProgress';
import type { CompletedWorkout } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { formatRelativeDay, formatVolume } from '@/utils/dateUtils';
import { triggerHaptic } from '@/utils/haptics';

export function HistoryView() {
  const history = useWorkoutStore((s) => s.history);
  const hasMoreHistory = useWorkoutStore((s) => s.hasMoreHistory);
  const isLoadingMoreHistory = useWorkoutStore((s) => s.isLoadingMoreHistory);
  const loadMoreHistory = useWorkoutStore((s) => s.loadMoreHistory);
  const weekly = useWeeklyProgress();
  const [selectedWorkout, setSelectedWorkout] = useState<CompletedWorkout | null>(null);

  const totalVolumeAllTime = history.reduce((sum, w) => sum + w.totalVolumeLb, 0);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-5 pb-12">
      {/* This Week Summary + Progress Bar */}
      <section
        aria-label="Weekly goal progress"
        className="rounded-[24px] bg-surface border border-white/[0.06] p-5 sm:p-6 shadow-card"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-white">
              This Week
            </h1>
            <p className="mt-1 text-xs text-lavender">
              Goal: {weekly.trainingFrequency} training days per week
            </p>
          </div>
          <div className="text-right">
            <p className="text-[22px] sm:text-[24px] font-bold tracking-tight text-white tabular-nums">
              {weekly.completedThisWeek} / {weekly.trainingFrequency}{' '}
              <span className="text-[16px] font-medium text-lavender-bright">days</span>
            </p>
            <p className="mt-0.5 text-xs text-lavender">
              {weekly.totalCompleted} workout{weekly.totalCompleted === 1 ? '' : 's'} completed
            </p>
          </div>
        </div>

        {/* Pale-yellow progress bar matching mockup */}
        <div
          className="mt-4 h-3.5 w-full overflow-hidden rounded-full bg-surface-subtle"
          role="progressbar"
          aria-valuenow={weekly.completedThisWeek}
          aria-valuemin={0}
          aria-valuemax={weekly.trainingFrequency}
          aria-label={`Weekly goal progress: ${weekly.completedThisWeek} of ${weekly.trainingFrequency} days`}
        >
          <div
            className="h-full rounded-full bg-sun transition-all duration-500"
            style={{ width: `${Math.max(8, weekly.progressPct)}%` }}
          />
        </div>

        {/* Subtle lifetime stats strip on wider screens */}
        <div className="mt-4 pt-4 border-t border-white/[0.06] grid grid-cols-3 gap-3 text-center sm:text-left">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-lavender">Total Sessions</p>
            <p className="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
              {weekly.totalCompleted}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-lavender">Total Volume</p>
            <p className="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
              {totalVolumeAllTime > 0
                ? `${totalVolumeAllTime.toLocaleString('en-US')} lb`
                : 'Bodyweight'}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-lavender">Avg Duration</p>
            <p className="mt-0.5 text-[16px] font-semibold text-white tabular-nums">
              {history.length > 0
                ? `${Math.round(
                    history.reduce((s, w) => s + w.durationMinutes, 0) / history.length,
                  )} min`
                : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Completed Workouts Compact List */}
      <section aria-label="Completed workouts" className="mt-6">
        <h2 className="text-[18px] font-semibold tracking-tight text-white mb-3.5">
          Completed Workouts
        </h2>

        {history.length === 0 ? (
          <div className="rounded-2xl bg-surface border border-white/[0.06] p-8 text-center">
            <p className="text-sm font-medium text-white">No workouts logged yet</p>
            <p className="mt-1 text-xs text-lavender">
              Complete your first session in the Workout tab to start tracking volume and readiness.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {history.map((workout) => (
              <button
                key={workout.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedWorkout(workout);
                }}
                className="w-full flex items-center justify-between gap-3.5 rounded-2xl bg-surface border border-white/[0.06] px-4 py-4 min-h-[72px] text-left hover:border-white/[0.14] active:scale-[0.99] transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sun text-canvas">
                    <Check className="h-4.5 w-4.5 stroke-[3]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[16px] font-semibold text-white truncate">
                      {workout.title}
                    </p>
                    <p className="mt-0.5 text-[13px] text-lavender tabular-nums truncate">
                      {formatRelativeDay(workout.dateISO)} · {workout.durationMinutes} min ·{' '}
                      {formatVolume(workout.totalVolumeLb)} · {workout.exerciseCount} ex
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4.5 w-4.5 shrink-0 text-lavender/70" aria-hidden="true" />
              </button>
            ))}

            {hasMoreHistory && (
              <button
                type="button"
                disabled={isLoadingMoreHistory}
                onClick={() => void loadMoreHistory()}
                className="w-full min-h-[46px] rounded-2xl border border-white/[0.08] bg-surface text-sm font-medium text-lavender-bright hover:border-white/20 hover:text-white disabled:opacity-50 transition"
              >
                {isLoadingMoreHistory ? 'Loading older workouts...' : 'Load older workouts'}
              </button>
            )}
          </div>
        )}
      </section>

      {/* Workout Detail Sheet */}
      <BottomSheet
        isOpen={Boolean(selectedWorkout)}
        onClose={() => setSelectedWorkout(null)}
        title={selectedWorkout?.title ?? 'Workout Summary'}
        subtitle={
          selectedWorkout
            ? `${formatRelativeDay(selectedWorkout.dateISO)} · ${selectedWorkout.durationMinutes} min · ${formatVolume(selectedWorkout.totalVolumeLb)}`
            : undefined
        }
      >
        {selectedWorkout && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle border border-white/[0.08] px-3 py-1 text-lavender-bright">
                <MapPin className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
                {LOCATION_META[selectedWorkout.locationId].label}
              </span>
              {selectedWorkout.averageEffort !== null && (
                <span className="inline-flex items-center rounded-full bg-coral-muted border border-coral/25 px-3 py-1 font-medium text-white">
                  Avg effort {selectedWorkout.averageEffort} / 10
                </span>
              )}
            </div>

            <div className="space-y-2">
              {selectedWorkout.exercises.map((ex, idx) => (
                <div
                  key={`${ex.exerciseId}-${idx}`}
                  className="rounded-xl bg-surface-subtle border border-white/[0.06] px-3.5 py-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-white truncate">{ex.name}</p>
                      <p className="text-xs text-lavender mt-0.5 tabular-nums">
                        {ex.setsCompleted} sets ·{' '}
                        {ex.trackingType === 'timed'
                          ? `${ex.totalReps} s total`
                          : `${ex.totalReps} total reps`}
                        {ex.topWeightLb > 0 ? ` · Top ${ex.topWeightLb} lb` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-medium text-white tabular-nums">
                        {ex.volumeLb > 0 ? `${ex.volumeLb.toLocaleString('en-US')} lb` : 'BW'}
                      </p>
                      {ex.effortRating !== null && (
                        <p className="text-[11px] text-sun mt-0.5">Effort {ex.effortRating}/10</p>
                      )}
                    </div>
                  </div>
                  {ex.completedSets && ex.completedSets.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/[0.05]">
                      {ex.completedSets.map((setRow) => (
                        <span
                          key={setRow.setNumber}
                          className="rounded-lg bg-surface px-2 py-0.5 text-[11px] text-lavender-bright tabular-nums"
                        >
                          S{setRow.setNumber}:{' '}
                          {ex.trackingType === 'weight_reps'
                            ? `${setRow.actualReps}×${setRow.actualWeightLb}lb`
                            : ex.trackingType === 'timed'
                              ? `${setRow.actualReps}s`
                              : `${setRow.actualReps} reps`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
