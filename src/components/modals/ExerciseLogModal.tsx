import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Disc,
  Dumbbell,
  Layers,
  Leaf,
  Minus,
  Pause,
  Play,
  PlayCircle,
  Plus,
  Sparkles,
  Timer,
  TrendingUp,
} from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { ExerciseThumbnail } from '@/components/ui/ExerciseThumbnail';
import { getExerciseById } from '@/data/exercises';
import { EQUIPMENT_LABELS, MUSCLE_META } from '@/data/metadata';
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

type ModalMode = 'log' | 'howto' | 'effort';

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
  const logSet = useWorkoutStore((s) => s.logSet);
  const submitExerciseEffort = useWorkoutStore((s) => s.submitExerciseEffort);
  const openRestTimer = useWorkoutStore((s) => s.openRestTimer);
  const startRestTimer = useWorkoutStore((s) => s.startRestTimer);
  const openPlateCalc = useWorkoutStore((s) => s.openPlateCalc);
  const restTimer = useWorkoutStore((s) => s.restTimer);
  const recovery = useRecovery();

  const definition = getExerciseById(exercise.exerciseId);
  const firstUncompleted = exercise.sets.find((s) => !s.completed);
  const allCompleted = exercise.sets.every((s) => s.completed);

  const [mode, setMode] = useState<ModalMode>(
    allCompleted && exercise.effortRating === null ? 'effort' : 'log',
  );
  const [activeSetNum, setActiveSetNum] = useState<number>(
    firstUncompleted?.setNumber ?? exercise.sets[exercise.sets.length - 1]?.setNumber ?? 1,
  );
  const [lastLoggedSummary, setLastLoggedSummary] = useState<string | null>(null);

  // Reset modal internal state if user advances seamlessly to the next exercise
  useEffect(() => {
    const nextPending = exercise.sets.find((s) => !s.completed);
    const isDone = exercise.sets.every((s) => s.completed);
    setMode(isDone && exercise.effortRating === null ? 'effort' : 'log');
    setActiveSetNum(nextPending?.setNumber ?? exercise.sets[exercise.sets.length - 1]?.setNumber ?? 1);
    setEffortValue(exercise.effortRating ?? 8);
    setLastLoggedSummary(null);
  }, [exercise.instanceId]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeSet =
    exercise.sets.find((s) => s.setNumber === activeSetNum) ?? exercise.sets[0];

  const [repsInput, setRepsInput] = useState<number>(activeSet?.actualReps ?? exercise.targetReps);
  const [weightInput, setWeightInput] = useState<number>(
    activeSet?.actualWeightLb ?? exercise.targetWeightLb,
  );
  const [effortValue, setEffortValue] = useState<number>(exercise.effortRating ?? 8);

  // Interactive How-to animated demo playback state
  const [isPlayingDemo, setIsPlayingDemo] = useState(true);
  const [demoPhaseIdx, setDemoPhaseIdx] = useState(0);

  const activeSetReps = activeSet?.actualReps;
  const activeSetWeight = activeSet?.actualWeightLb;

  // Sync stepper values when active set changes
  useEffect(() => {
    if (activeSetReps === undefined || activeSetWeight === undefined) return;
    setRepsInput(activeSetReps);
    setWeightInput(activeSetWeight);
  }, [activeSetNum, activeSetReps, activeSetWeight]);

  // Cycle animated form cues in How-to view
  useEffect(() => {
    if (mode !== 'howto' || !isPlayingDemo || !definition) return;
    const phaseCount = definition.formPhases.length || 1;
    const id = window.setInterval(() => {
      setDemoPhaseIdx((prev) => (prev + 1) % phaseCount);
    }, 2400);
    return () => window.clearInterval(id);
  }, [mode, isPlayingDemo, definition]);

  const weightStep = definition?.weightIncrementLb && definition.weightIncrementLb > 0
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
    const result = logSet(exercise.instanceId, activeSetNum, repsInput, isWeighted ? weightInput : 0);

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

    // Advance to next incomplete set
    const nextIncomplete = exercise.sets.find(
      (s) => s.setNumber !== activeSetNum && !s.completed,
    );
    if (nextIncomplete) {
      setActiveSetNum(nextIncomplete.setNumber);
    } else if (activeSetNum < exercise.sets.length) {
      setActiveSetNum(activeSetNum + 1);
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

  const sheetTitle =
    mode === 'howto'
      ? `How-to: ${exercise.name}`
      : mode === 'effort'
        ? 'Set Complete'
        : 'Log Set';

  const sliderPct = (effortValue / 10) * 100;

  return (
    <BottomSheet
      isOpen
      onClose={onClose}
      title={sheetTitle}
      headerLeft={
        mode === 'howto' ? (
          <button
            type="button"
            onClick={() => setMode('log')}
            aria-label="Back to Log Set"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-lavender-bright hover:text-white transition"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
        ) : undefined
      }
    >
      {/* ===================== MODE 1: LOG SET ===================== */}
      {mode === 'log' && (
        <div className="space-y-5">
          {/* Exercise summary + How-to button */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <ExerciseThumbnail visual={exercise.visual} size="sm" />
              <div className="min-w-0">
                <h3 className="text-[16px] font-semibold text-white truncate">
                  {exercise.name}
                </h3>
                <p className="text-[13px] text-lavender tabular-nums">
                  Set {activeSetNum} of {exercise.sets.length}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setDemoPhaseIdx(0);
                setIsPlayingDemo(true);
                setMode('howto');
              }}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-surface-elevated px-3.5 py-1.5 text-[13px] font-medium text-white hover:border-white/25 active:scale-95 transition"
            >
              <PlayCircle className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
              <span>How-to</span>
            </button>
          </div>

          {/* Per-Set Selector Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {exercise.sets.map((s) => {
              const isCurrent = s.setNumber === activeSetNum;
              return (
                <button
                  key={s.setNumber}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveSetNum(s.setNumber);
                  }}
                  className={`flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                    isCurrent
                      ? 'border-coral bg-coral-muted text-white'
                      : s.completed
                        ? 'border-sun/30 bg-sun-soft text-sun'
                        : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
                  }`}
                >
                  {s.completed && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
                  <span>Set {s.setNumber}</span>
                </button>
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
            {/* Reps / Seconds control */}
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

            {/* Weight control (weighted exercises) */}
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

          {/* If all sets are already done, offer direct jump to Effort Feedback */}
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

      {/* ===================== MODE 2: HOW-TO DETAIL ===================== */}
      {mode === 'howto' && definition && (
        <div className="space-y-5">
          {/* Interactive Short Video / Form Cue Stage */}
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#2a2b38] via-[#21222e] to-[#171720] aspect-video flex flex-col justify-between p-4">
            {/* Top phase indicator */}
            <div className="flex items-center justify-between gap-2 z-10">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/50 backdrop-blur-sm px-2.5 py-1 text-[11px] font-medium text-sun">
                Phase {demoPhaseIdx + 1}/{definition.formPhases.length}:{' '}
                {definition.formPhases[demoPhaseIdx]?.label}
              </span>
              <span className="rounded-md bg-black/60 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums">
                {definition.videoDuration}
              </span>
            </div>

            {/* Centered animated visual + Play/Pause control */}
            <div className="flex flex-col items-center justify-center gap-2 my-1">
              <div className="relative flex items-center justify-center">
                <ExerciseThumbnail
                  visual={definition.visual}
                  size="lg"
                  className={`transition-transform duration-700 ${
                    isPlayingDemo && demoPhaseIdx % 2 === 1 ? 'scale-105' : 'scale-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setIsPlayingDemo((p) => !p);
                  }}
                  aria-label={isPlayingDemo ? 'Pause movement preview' : 'Play movement preview'}
                  className="absolute -bottom-2 -right-2 flex h-9 w-9 items-center justify-center rounded-full bg-coral text-white shadow-coral hover:bg-coral-hover active:scale-95 transition"
                >
                  {isPlayingDemo ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-0.5" />
                  )}
                </button>
              </div>
              <p className="text-center text-xs font-medium text-white/95 max-w-[280px] leading-snug">
                {definition.formPhases[demoPhaseIdx]?.cue}
              </p>
            </div>

            {/* Phase progress scrubber */}
            <div className="grid grid-cols-4 gap-1.5 z-10">
              {definition.formPhases.map((phase, idx) => (
                <button
                  key={phase.label}
                  type="button"
                  onClick={() => setDemoPhaseIdx(idx)}
                  aria-label={`Jump to phase ${idx + 1}: ${phase.label}`}
                  className="h-1.5 rounded-full overflow-hidden bg-white/15"
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      idx <= demoPhaseIdx ? 'w-full bg-coral' : 'w-0'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Structured Info Rows matching mockup */}
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 text-lavender-bright shrink-0">
                <Dumbbell className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div className="space-y-1.5">
                <h4 className="text-[14px] font-semibold text-white">Instructions</h4>
                <p className="text-[13px] leading-relaxed text-lavender-bright">
                  {definition.summaryCue}
                </p>
                <ol className="list-decimal list-inside space-y-1 text-[12.5px] leading-relaxed text-lavender pt-1">
                  {definition.instructions.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="flex items-start gap-3 pt-3 border-t border-white/[0.06]">
              <span className="mt-0.5 text-lavender-bright shrink-0">
                <Leaf className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <h4 className="text-[14px] font-semibold text-white">Target Muscles</h4>
                <p className="mt-0.5 text-[13px] text-lavender">
                  {definition.primaryMuscles.map((m) => MUSCLE_META[m].label).join(', ')}
                  {definition.secondaryMuscles.length > 0 && (
                    <span className="text-lavender-dim">
                      {' '}
                      (Secondary:{' '}
                      {definition.secondaryMuscles.map((m) => MUSCLE_META[m].label).join(', ')})
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 pt-3 border-t border-white/[0.06]">
              <span className="mt-0.5 text-lavender-bright shrink-0">
                <Layers className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <div>
                <h4 className="text-[14px] font-semibold text-white">Equipment</h4>
                <p className="mt-0.5 text-[13px] text-lavender">
                  {definition.requiredEquipment.length === 0 ||
                  definition.requiredEquipment[0] === 'bodyweight'
                    ? 'None (Bodyweight)'
                    : definition.requiredEquipment.map((eq) => EQUIPMENT_LABELS[eq]).join(', ')}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMode('log')}
            className="w-full min-h-[48px] rounded-full bg-surface-elevated border border-white/10 text-sm font-semibold text-white hover:border-white/25 transition"
          >
            Back to Log Set
          </button>
        </div>
      )}

      {/* ===================== MODE 3: SET COMPLETE / EFFORT FEEDBACK ===================== */}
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

          {/* 0-10 Effort Slider matching mockup */}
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
                background: `linear-gradient(90deg, #e74770 0%, #e74770 ${sliderPct}%, #323244 ${sliderPct}%, #323244 100%)`,
                borderRadius: '9999px',
                height: '10px',
              }}
            />
            <div className="mt-2.5 flex items-center justify-between text-[13px] font-medium text-lavender-bright">
              <span>0 — Easy</span>
              <span>10 — Max effort</span>
            </div>
          </div>

          {/* Live Next-Session Adaptation Preview */}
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

          {/* Primary Save Feedback buttons (seamless next exercise continuation) */}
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

          {/* Utility actions matching mockup */}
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
  );
}
