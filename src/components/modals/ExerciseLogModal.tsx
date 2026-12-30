import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Disc,
  Minus,
  PlayCircle,
  Plus,
  Sparkles,
  Timer,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { ExerciseHowToModal } from '@/components/modals/ExerciseHowToModal';
import { ReplaceExerciseSheet } from '@/components/modals/ReplaceExerciseSheet';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { ExerciseThumbnail } from '@/components/ui/ExerciseThumbnail';
import { getExerciseById } from '@/data/exercises';
import { getCuratedVideoRef } from '@/data/exerciseVideos';
import { evaluateExerciseProgression } from '@/engine/progressionRules';
import { useRecovery } from '@/hooks/useRecovery';
import type { WorkoutExercise } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { formatDurationCompact } from '@/utils/dateUtils';
import { triggerHaptic } from '@/utils/haptics';

interface ExerciseLogModalProps {
  exercise: WorkoutExercise;
  nextExerciseName?: string;
  onAdvanceNext?: () => void;
  onClose: () => void;
}

type ModalMode = 'log' | 'effort';

function getEffortGuidance(value: number): string {
  if (value <= 3) return 'Very light — we will increase load or volume next session.';
  if (value <= 5) return 'Manageable — room to step up target load next time.';
  if (value <= 7) return 'Productive zone — steady progressive overload scheduled.';
  if (value === 8) return 'Strong working effort — ideal stimulus with controlled fatigue.';
  if (value === 9) return 'Near maximal — we will hold or trim slightly to protect recovery.';
  return 'Max effort — we will dial back slightly next session to keep progress sustainable.';
}

export function ExerciseLogModal({
  exercise,
  nextExerciseName,
  onAdvanceNext,
  onClose,
}: ExerciseLogModalProps) {
  const activeWorkoutExercises = useWorkoutStore((s) => s.activeWorkout.exercises);
  const logSet = useWorkoutStore((s) => s.logSet);
  const removeSet = useWorkoutStore((s) => s.removeSet);
  const replaceExercise = useWorkoutStore((s) => s.replaceExercise);
  const submitExerciseEffort = useWorkoutStore((s) => s.submitExerciseEffort);
  const openRestTimer = useWorkoutStore((s) => s.openRestTimer);
  const startRestTimer = useWorkoutStore((s) => s.startRestTimer);
  const openPlateCalc = useWorkoutStore((s) => s.openPlateCalc);
  const restTimer = useWorkoutStore((s) => s.restTimer);
  const recovery = useRecovery();

  const definition = getExerciseById(exercise.exerciseId);
  const curatedVideo = definition ? (definition.videoRef ?? getCuratedVideoRef(definition.id)) : undefined;
  const firstUncompleted = exercise.sets.find((s) => !s.completed);
  const allCompleted = exercise.sets.every((s) => s.completed);
  const hasCompletedSets = exercise.sets.some((s) => s.completed);

  const [mode, setMode] = useState<ModalMode>(
    allCompleted && exercise.effortRating === null ? 'effort' : 'log',
  );
  const [howToOpen, setHowToOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [activeSetNum, setActiveSetNum] = useState<number>(
    firstUncompleted?.setNumber ?? exercise.sets[exercise.sets.length - 1]?.setNumber ?? 1,
  );
  const [lastLoggedSummary, setLastLoggedSummary] = useState<string | null>(null);

  const activeSet =
    exercise.sets.find((s) => s.setNumber === activeSetNum) ?? exercise.sets[0];

  const [repsInput, setRepsInput] = useState<number>(activeSet?.actualReps ?? exercise.targetReps);
  const [weightInput, setWeightInput] = useState<number>(
    activeSet?.actualWeightLb ?? exercise.targetWeightLb,
  );
  const [effortValue, setEffortValue] = useState<number>(exercise.effortRating ?? 8);

  // Reset modal internal state if user advances to the next exercise or replaces in place
  useEffect(() => {
    const nextPending = exercise.sets.find((s) => !s.completed);
    const isDone = exercise.sets.every((s) => s.completed);
    const nextSetNum =
      nextPending?.setNumber ?? exercise.sets[exercise.sets.length - 1]?.setNumber ?? 1;
    const nextActiveSet =
      exercise.sets.find((s) => s.setNumber === nextSetNum) ?? exercise.sets[0];
    setMode(isDone && exercise.effortRating === null ? 'effort' : 'log');
    setHowToOpen(false);
    setReplaceOpen(false);
    setActiveSetNum(nextSetNum);
    setRepsInput(nextActiveSet?.actualReps ?? exercise.targetReps);
    setWeightInput(nextActiveSet?.actualWeightLb ?? exercise.targetWeightLb);
    setEffortValue(exercise.effortRating ?? 8);
    setLastLoggedSummary(null);
  }, [exercise.instanceId, exercise.exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeSetReps = activeSet?.actualReps;
  const activeSetWeight = activeSet?.actualWeightLb;

  useEffect(() => {
    if (activeSetReps === undefined || activeSetWeight === undefined) return;
    setRepsInput(activeSetReps);
    setWeightInput(activeSetWeight);
  }, [activeSetNum, activeSetReps, activeSetWeight]);

  const weightStep =
    definition?.weightIncrementLb && definition.weightIncrementLb > 0
      ? definition.weightIncrementLb
      : 5;
  const repStep = exercise.trackingType === 'timed' ? 5 : 1;
  const isWeighted = exercise.trackingType === 'weight_reps';

  const liveProgressionPreview = useMemo(() => {
    if (!definition) return null;
    return evaluateExerciseProgression(definition, exercise.sets, effortValue, recovery);
  }, [definition, exercise.sets, effortValue, recovery]);

  const handleLogSet = () => {
    triggerHaptic('medium');
    const result = logSet(
      exercise.instanceId,
      activeSetNum,
      repsInput,
      isWeighted ? weightInput : 0,
    );

    const summaryText = isWeighted
      ? `Set ${activeSetNum} logged · ${repsInput} × ${weightInput} lb`
      : exercise.trackingType === 'timed'
        ? `Set ${activeSetNum} logged · ${repsInput} s`
        : `Set ${activeSetNum} logged · ${repsInput} reps`;
    setLastLoggedSummary(summaryText);

    if (result.allSetsCompleted) {
      triggerHaptic('success');
      setMode('effort');
      return;
    }

    const nextIncomplete = exercise.sets.find(
      (s) => s.setNumber !== activeSetNum && !s.completed,
    );
    if (nextIncomplete) {
      setActiveSetNum(nextIncomplete.setNumber);
    } else if (activeSetNum < exercise.sets.length) {
      setActiveSetNum(activeSetNum + 1);
    }
  };

  const handleRemoveSet = (setNumber: number) => {
    if (exercise.sets.length <= 1) return;
    triggerHaptic('light');
    const remainingBeforeReindex = exercise.sets.filter((s) => s.setNumber !== setNumber);
    const result = removeSet(exercise.instanceId, setNumber);
    if (!result.removed) return;

    const nextLength = remainingBeforeReindex.length;
    if (result.allSetsCompleted && exercise.effortRating === null) {
      triggerHaptic('success');
      setActiveSetNum(nextLength);
      setMode('effort');
      return;
    }

    if (setNumber < activeSetNum) {
      setActiveSetNum((prev) => Math.max(1, prev - 1));
    } else if (setNumber === activeSetNum) {
      const reindexed = remainingBeforeReindex.map((s, idx) => ({ ...s, setNumber: idx + 1 }));
      const nextIncomplete = reindexed.find((s) => !s.completed);
      setActiveSetNum(nextIncomplete?.setNumber ?? Math.min(activeSetNum, nextLength));
    } else if (activeSetNum > nextLength) {
      setActiveSetNum(nextLength);
    }
  };

  const handleReplaceExercise = (newExerciseId: string) => {
    const result = replaceExercise(exercise.instanceId, newExerciseId);
    if (result.replaced) {
      setReplaceOpen(false);
    }
  };

  const handleSaveEffort = (advance: boolean) => {
    triggerHaptic('success');
    submitExerciseEffort(exercise.instanceId, effortValue);
    if (advance && onAdvanceNext) {
      onAdvanceNext();
    } else {
      onClose();
    }
  };

  const sheetTitle = mode === 'effort' ? 'Set Complete' : 'Log Set';
  const sliderPct = (effortValue / 10) * 100;

  const handleSheetClose = () => {
    if (howToOpen) {
      setHowToOpen(false);
      return;
    }
    if (replaceOpen) {
      setReplaceOpen(false);
      return;
    }
    onClose();
  };

  return (
    <>
      <BottomSheet isOpen onClose={handleSheetClose} title={sheetTitle}>
        {/* ===================== MODE 1: LOG SET ===================== */}
        {mode === 'log' && (
          <div className="space-y-4">
            {/* Compact Preview Strip + Exercise Name + How-To & Replace Actions */}
            <div className="space-y-2.5 rounded-2xl border border-white/[0.07] bg-surface-subtle p-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setHowToOpen(true);
                    }}
                    aria-label={`Open How-To video and instructions for ${exercise.name}`}
                    className="relative shrink-0 group"
                  >
                    <ExerciseThumbnail visual={exercise.visual} size="sm" />
                    <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-coral text-white shadow-sm">
                      <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </button>
                  <div className="min-w-0">
                    <h3 className="text-[15.5px] font-semibold text-white truncate">
                      {exercise.name}
                    </h3>
                    <p className="text-[12.5px] text-lavender tabular-nums">
                      Set {activeSetNum} of {exercise.sets.length}
                      {curatedVideo ? ` · ${curatedVideo.duration} guide` : ''}
                    </p>
                  </div>
                </div>

                {hasCompletedSets && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setHowToOpen(true);
                    }}
                    className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-surface-elevated px-3.5 py-1.5 text-[13px] font-medium text-white hover:border-coral/50 active:scale-95 transition"
                  >
                    <PlayCircle className="h-4 w-4 text-coral" aria-hidden="true" />
                    <span>How-To</span>
                  </button>
                )}
              </div>

              {!hasCompletedSets && (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setHowToOpen(true);
                    }}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-elevated px-3 py-1.5 text-[13px] font-medium text-white hover:border-coral/50 active:scale-95 transition"
                  >
                    <PlayCircle className="h-4 w-4 text-coral" aria-hidden="true" />
                    <span>How-To</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setReplaceOpen(true);
                    }}
                    aria-label={`Replace ${exercise.name} with another exercise`}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-surface-elevated px-3 py-1.5 text-[13px] font-medium text-lavender-bright hover:border-white/25 hover:text-white active:scale-95 transition"
                  >
                    <ArrowLeftRight className="h-4 w-4 text-sun" aria-hidden="true" />
                    <span>Replace</span>
                  </button>
                </div>
              )}
            </div>

            {/* Per-Set Rows (select any set to edit/log; remove uncompleted sets when >1 remain) */}
            <div className="space-y-1.5 max-h-[196px] overflow-y-auto overscroll-contain pr-0.5">
              {exercise.sets.map((s) => {
                const isCurrent = s.setNumber === activeSetNum;
                const canRemove = !s.completed && exercise.sets.length > 1;
                const setSummary = isWeighted
                  ? `${s.actualReps} × ${s.actualWeightLb} lb`
                  : exercise.trackingType === 'timed'
                    ? `${s.actualReps} s`
                    : `${s.actualReps} reps`;
                return (
                  <div
                    key={s.setNumber}
                    className={`flex items-center gap-1.5 rounded-xl border transition ${
                      isCurrent
                        ? 'border-coral bg-coral-muted'
                        : s.completed
                          ? 'border-sun/30 bg-sun-soft'
                          : 'border-white/[0.07] bg-surface-subtle hover:border-white/15'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setActiveSetNum(s.setNumber);
                      }}
                      className="flex flex-1 min-h-[42px] items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium"
                    >
                      <span
                        className={`inline-flex items-center gap-1.5 ${
                          isCurrent
                            ? 'text-white font-semibold'
                            : s.completed
                              ? 'text-sun'
                              : 'text-lavender-bright'
                        }`}
                      >
                        {s.completed && (
                          <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                        )}
                        <span>Set {s.setNumber}</span>
                      </span>
                      <span
                        className={`tabular-nums ${
                          isCurrent
                            ? 'text-white'
                            : s.completed
                              ? 'text-sun/90'
                              : 'text-lavender'
                        }`}
                      >
                        {setSummary}
                      </span>
                    </button>

                    {canRemove && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveSet(s.setNumber);
                        }}
                        aria-label={`Remove Set ${s.setNumber}`}
                        title={`Remove Set ${s.setNumber}`}
                        className="mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-lavender hover:bg-white/[0.06] hover:text-coral active:scale-95 transition"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Instant post-set logged confirmation + 1-tap rest launch */}
            {lastLoggedSummary && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-sun/25 bg-sun-soft px-3.5 py-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-white truncate">
                  <Check className="h-4 w-4 text-sun shrink-0 stroke-[3]" aria-hidden="true" />
                  <span className="truncate">{lastLoggedSummary}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    startRestTimer(exercise.restSec);
                  }}
                  className="shrink-0 rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-sun border border-sun/30 hover:bg-surface-elevated transition"
                >
                  {restTimer.isRunning
                    ? formatDurationCompact(restTimer.remainingSeconds)
                    : `Rest ${formatDurationCompact(exercise.restSec)}`}
                </button>
              </div>
            )}

            {/* Adaptation note if present */}
            {!lastLoggedSummary && exercise.adaptationNote && (
              <div className="flex items-center gap-2 rounded-xl bg-surface-warm/70 border border-sun/15 px-3 py-2 text-xs text-lavender-bright">
                <Sparkles className="h-3.5 w-3.5 text-sun shrink-0" aria-hidden="true" />
                <span>{exercise.adaptationNote}</span>
              </div>
            )}

            {/* Steppers: Reps / Seconds + Weight (lb) */}
            <div className={`grid gap-3 ${isWeighted ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <div className="space-y-1.5">
                <label
                  htmlFor="set-reps-input"
                  className="block text-xs font-medium text-lavender"
                >
                  {exercise.trackingType === 'timed' ? 'Duration (sec)' : 'Reps'}
                </label>
                <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-surface-subtle p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setRepsInput((v) => Math.max(1, v - repStep));
                    }}
                    aria-label={`Decrease ${exercise.trackingType === 'timed' ? 'seconds' : 'reps'}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-lavender-bright hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
                  >
                    <Minus className="h-4.5 w-4.5" />
                  </button>
                  <input
                    id="set-reps-input"
                    type="number"
                    inputMode="numeric"
                    value={repsInput}
                    onChange={(e) => setRepsInput(Math.max(0, Number(e.target.value) || 0))}
                    className="w-14 bg-transparent text-center text-[20px] font-bold text-white tabular-nums focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setRepsInput((v) => v + repStep);
                    }}
                    aria-label={`Increase ${exercise.trackingType === 'timed' ? 'seconds' : 'reps'}`}
                    className="flex h-11 w-11 items-center justify-center rounded-xl text-lavender-bright hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
                  >
                    <Plus className="h-4.5 w-4.5" />
                  </button>
                </div>
              </div>

              {isWeighted && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="set-weight-input"
                    className="block text-xs font-medium text-lavender"
                  >
                    Weight (lb)
                  </label>
                  <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-surface-subtle p-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setWeightInput((v) => Math.max(0, v - weightStep));
                      }}
                      aria-label="Decrease weight"
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-lavender-bright hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
                    >
                      <Minus className="h-4.5 w-4.5" />
                    </button>
                    <input
                      id="set-weight-input"
                      type="number"
                      inputMode="decimal"
                      step="2.5"
                      value={weightInput}
                      onChange={(e) => setWeightInput(Math.max(0, Number(e.target.value) || 0))}
                      className="w-16 bg-transparent text-center text-[20px] font-bold text-white tabular-nums focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setWeightInput((v) => v + weightStep);
                      }}
                      aria-label="Increase weight"
                      className="flex h-11 w-11 items-center justify-center rounded-xl text-lavender-bright hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
                    >
                      <Plus className="h-4.5 w-4.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Primary Log Set CTA */}
            <button
              type="button"
              onClick={handleLogSet}
              className="w-full min-h-[52px] rounded-full bg-coral px-5 py-3.5 text-[16px] font-semibold text-white shadow-coral hover:bg-coral-hover active:scale-[0.99] transition"
            >
              {activeSet?.completed ? `Update Set ${activeSetNum}` : `Log Set ${activeSetNum}`}
            </button>

            {allCompleted && (
              <button
                type="button"
                onClick={() => setMode('effort')}
                className="w-full min-h-[44px] rounded-full border border-sun/30 bg-sun-soft text-sm font-semibold text-sun hover:bg-sun/20 transition"
              >
                {exercise.effortRating !== null
                  ? `Edit Effort Rating (${exercise.effortRating}/10)`
                  : 'Rate Exercise Effort (0–10)'}
              </button>
            )}

            {/* Quick Rest Timer & Plate Calc row */}
            <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openRestTimer(exercise.restSec, exercise.name, false);
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface-subtle px-3 py-2 text-[13px] font-medium text-white hover:border-white/20 transition"
              >
                <Timer className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>
                  {restTimer.isRunning
                    ? formatDurationCompact(restTimer.remainingSeconds)
                    : `Rest (${exercise.restSec}s)`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openPlateCalc(isWeighted ? weightInput : 135);
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface-subtle px-3 py-2 text-[13px] font-medium text-white hover:border-white/20 transition"
              >
                <Disc className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>Plate Calc</span>
              </button>
            </div>
          </div>
        )}

        {/* ===================== MODE 2: SET COMPLETE / EFFORT FEEDBACK ===================== */}
        {mode === 'effort' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[16px] font-semibold text-white">How was the effort?</p>
                <p className="text-xs text-lavender mt-0.5">
                  {exercise.name} · All {exercise.sets.length} sets logged
                </p>
              </div>
              <span
                className="flex h-10 min-w-[44px] items-center justify-center rounded-xl bg-coral px-3 text-[18px] font-bold text-white tabular-nums shadow-coral"
                aria-live="polite"
              >
                {effortValue}
              </span>
            </div>

            <div className="pt-2">
              <input
                type="range"
                min={0}
                max={10}
                step={1}
                value={effortValue}
                aria-label="Exercise effort from 0 Easy to 10 Max effort"
                onChange={(e) => {
                  triggerHaptic('light');
                  setEffortValue(Number(e.target.value));
                }}
                className="ww-slider w-full"
                style={{
                  background: `linear-gradient(90deg, var(--color-accent-primary) 0%, var(--color-accent-primary) ${sliderPct}%, var(--color-track-neutral) ${sliderPct}%, var(--color-track-neutral) 100%)`,
                  borderRadius: 'var(--radius-pill)',
                  height: '10px',
                }}
              />
              <div className="mt-2.5 flex items-center justify-between text-[13px] font-medium text-lavender-bright">
                <span>0 — Easy</span>
                <span>10 — Max effort</span>
              </div>
            </div>

            <div className="rounded-2xl border border-sun/20 bg-surface-warm/75 p-3.5 space-y-2">
              <div className="flex items-start gap-2.5">
                <Sparkles className="h-4 w-4 text-sun shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 min-w-0">
                  <p className="text-[13px] font-medium text-white leading-snug">
                    {getEffortGuidance(effortValue)}
                  </p>
                  <p className="text-xs text-lavender">
                    This feedback updates future target weights, reps, and recovery timing.
                  </p>
                </div>
              </div>

              {liveProgressionPreview && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-canvas/55 border border-white/[0.06] px-3 py-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-lavender">
                    <TrendingUp className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
                    <span>Next target:</span>
                  </span>
                  <span className="font-semibold text-white tabular-nums">
                    {liveProgressionPreview.nextPrescriptionLabel}{' '}
                    <span className="text-sun">({liveProgressionPreview.deltaLabel})</span>
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              {nextExerciseName && onAdvanceNext ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleSaveEffort(true)}
                    className="flex w-full min-h-[52px] items-center justify-center gap-2 rounded-full bg-coral px-5 py-3.5 text-[15px] font-semibold text-white shadow-coral hover:bg-coral-hover active:scale-[0.99] transition"
                  >
                    <span className="truncate">Save & Next: {nextExerciseName}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveEffort(false)}
                    className="w-full min-h-[44px] rounded-full border border-white/10 bg-surface-subtle text-sm font-medium text-lavender-bright hover:text-white transition"
                  >
                    Save & Return to Workout
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSaveEffort(false)}
                  className="w-full min-h-[52px] rounded-full bg-coral px-5 py-3.5 text-[16px] font-semibold text-white shadow-coral hover:bg-coral-hover active:scale-[0.99] transition"
                >
                  Save Effort & Continue
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openRestTimer(exercise.restSec, exercise.name, true);
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface-subtle px-3 py-2 text-[13px] font-medium text-white hover:border-white/20 transition"
              >
                <Timer className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>Rest Timer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openPlateCalc(isWeighted ? weightInput : 135);
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface-subtle px-3 py-2 text-[13px] font-medium text-white hover:border-white/20 transition"
              >
                <Disc className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>Plate Calc</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* Full-Screen In-App How-To Overlay (preserves all Log Set inputs and active Rest Timer) */}
      {howToOpen && definition && (
        <ExerciseHowToModal definition={definition} onClose={() => setHowToOpen(false)} />
      )}

      {/* Fitbod-Style Replace Exercise Picker Sheet (coordinated via ref-counted scrollLock) */}
      <ReplaceExerciseSheet
        isOpen={replaceOpen}
        currentExercise={exercise}
        activeExerciseIds={activeWorkoutExercises.map((e) => e.exerciseId)}
        onSelect={handleReplaceExercise}
        onClose={() => setReplaceOpen(false)}
      />
    </>
  );
}
