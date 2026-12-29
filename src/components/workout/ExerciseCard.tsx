import { Check, Sparkles } from 'lucide-react';
import { Card, Pill } from '@/components/ui';
import { ExerciseThumbnail } from '@/components/ui/ExerciseThumbnail';
import type { WorkoutExercise } from '@/models/types';

interface ExerciseCardProps {
  exercise: WorkoutExercise;
  onOpen: (exercise: WorkoutExercise) => void;
  onQuickToggle: (instanceId: string) => void;
}

function formatExercisePrescription(exercise: WorkoutExercise): string {
  if (exercise.trackingType === 'timed') {
    return `${exercise.plannedSets} × ${exercise.targetReps} s`;
  }
  if (exercise.trackingType === 'bodyweight_reps') {
    return `${exercise.plannedSets} × ${exercise.targetReps} reps`;
  }
  return `${exercise.plannedSets} × ${exercise.targetReps} @ ${exercise.targetWeightLb} lb`;
}

export function ExerciseCard({ exercise, onOpen, onQuickToggle }: ExerciseCardProps) {
  const completedCount = exercise.sets.filter((s) => s.completed).length;
  const totalSets = exercise.sets.length;
  const isAllDone = completedCount === totalSets && totalSets > 0;
  const isPartial = completedCount > 0 && !isAllDone;

  return (
    <Card
      variant="inset"
      padding="sm"
      className={`group flex items-center gap-3.5 transition ${
        isAllDone
          ? 'border-sun/25 bg-surface-subtle/80'
          : 'hover:border-white/[0.12]'
      }`}
    >
      {/* Main tap area opens exercise logging sheet */}
      <button
        type="button"
        onClick={() => onOpen(exercise)}
        className="flex flex-1 items-center gap-3.5 text-left min-w-0 py-0.5"
        aria-label={`Log sets for ${exercise.name}, ${formatExercisePrescription(exercise)}`}
      >
        <ExerciseThumbnail visual={exercise.visual} />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3
              className={`text-[15px] font-semibold leading-snug truncate ${
                isAllDone ? 'text-lavender-bright' : 'text-white'
              }`}
            >
              {exercise.name}
            </h3>
          </div>

          <p className="mt-0.5 text-[13px] text-lavender tabular-nums">
            {formatExercisePrescription(exercise)}
          </p>

          {(isPartial || exercise.effortRating !== null || exercise.adaptationNote) && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
              {isPartial && (
                <span className="font-medium text-coral">
                  {completedCount}/{totalSets} sets logged
                </span>
              )}
              {exercise.effortRating !== null && (
                <Pill tone="moderate" size="sm" className="border-transparent bg-sun-soft px-2 text-sun">
                  Effort {exercise.effortRating}/10
                </Pill>
              )}
              {!isPartial && exercise.effortRating === null && exercise.adaptationNote && (
                <span className="inline-flex items-center gap-1 text-sun/90 truncate max-w-[210px]">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Adapted target</span>
                </span>
              )}
            </div>
          )}
        </div>
      </button>

      {/* Right completion ring tap target (44x44 accessible area) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onQuickToggle(exercise.instanceId);
        }}
        aria-label={
          isAllDone
            ? `Mark ${exercise.name} incomplete`
            : `Mark all sets of ${exercise.name} complete`
        }
        aria-pressed={isAllDone}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/[0.05] active:scale-95 transition"
      >
        {isAllDone ? (
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sun text-canvas shadow-sm">
            <Check className="h-4 w-4 stroke-[3]" />
          </span>
        ) : isPartial ? (
          <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-coral text-[11px] font-semibold text-coral">
            {completedCount}
          </span>
        ) : (
          <span className="h-7 w-7 rounded-full border-2 border-white/25 group-hover:border-white/45 transition" />
        )}
      </button>
    </Card>
  );
}
