import { ArrowLeftRight, Check, RotateCcw } from 'lucide-react';
import { Card, Pill } from '@/components/ui';
import { ExerciseThumbnail } from '@/components/ui/ExerciseThumbnail';
import { LOCATION_META } from '@/data/metadata';
import type { ActiveWorkout, SessionFocus, WorkoutExercise } from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';

interface PlanLineupCardProps {
  activeWorkout: ActiveWorkout;
  focusOverrides?: Record<string, string>;
  onOpenReplaceSlot: (slotIndex: number, exercise: WorkoutExercise) => void;
  onClearOverrides: (focus: SessionFocus) => void;
}

function formatLineupPrescription(ex: WorkoutExercise): string {
  if (ex.trackingType === 'timed') {
    return `${ex.plannedSets} × ${ex.targetReps} s`;
  }
  if (ex.trackingType === 'bodyweight_reps') {
    return `${ex.plannedSets} × ${ex.targetReps} reps`;
  }
  return `${ex.plannedSets} × ${ex.targetReps} @ ${ex.targetWeightLb} lb`;
}

export function PlanLineupCard({
  activeWorkout,
  focusOverrides,
  onOpenReplaceSlot,
  onClearOverrides,
}: PlanLineupCardProps) {
  const locationLabel = LOCATION_META[activeWorkout.locationId].label;
  const overrideCount = focusOverrides ? Object.keys(focusOverrides).length : 0;

  return (
    <Card as="section" aria-label="Planned session lineup" className="rounded-card-compact">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-white">Upcoming Session Lineup</h2>
          <p className="mt-0.5 text-xs text-lavender">
            {activeWorkout.title} · {activeWorkout.exercises.length} exercises · {locationLabel}
          </p>
        </div>

        {overrideCount > 0 && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onClearOverrides(activeWorkout.title);
            }}
            className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-surface-subtle px-3 text-xs font-medium text-lavender-bright hover:border-white/25 hover:text-white active:scale-95 transition"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset swaps</span>
          </button>
        )}
      </div>

      <p className="mt-2.5 text-xs text-lavender leading-relaxed">
        Swap any movement before you train — pinned slots carry into future {activeWorkout.title}{' '}
        sessions when your location has the required gear.
      </p>

      <div className="mt-3.5 space-y-2">
        {activeWorkout.exercises.map((exercise, slotIndex) => {
          const hasCompletedSets = exercise.sets.some((s) => s.completed);
          const isPinned = Boolean(focusOverrides?.[String(slotIndex)] === exercise.exerciseId);

          return (
            <div
              key={exercise.instanceId}
              className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-surface-subtle p-2.5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ExerciseThumbnail visual={exercise.visual} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p className="text-[14px] font-semibold text-white truncate">{exercise.name}</p>
                    {isPinned && (
                      <Pill
                        tone="moderate"
                        size="sm"
                        className="shrink-0 border-transparent bg-sun-soft px-2 text-[10px] text-sun"
                      >
                        Pinned
                      </Pill>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-lavender tabular-nums">
                    {formatLineupPrescription(exercise)}
                  </p>
                </div>
              </div>

              {hasCompletedSets ? (
                <span className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-sun-soft px-2.5 text-[11px] font-semibold text-sun">
                  <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />
                  <span>Logged</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onOpenReplaceSlot(slotIndex, exercise);
                  }}
                  aria-label={`Replace ${exercise.name} in planned lineup`}
                  className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-surface-elevated px-3 py-1.5 text-xs font-medium text-lavender-bright hover:border-coral/45 hover:text-white active:scale-95 transition"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
                  <span>Replace</span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
