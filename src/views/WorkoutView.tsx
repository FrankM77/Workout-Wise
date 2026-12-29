import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  ChevronRight,
  Disc,
  Dumbbell,
  Home,
  Pause,
  PersonStanding,
  Play,
  RefreshCw,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DailyReadinessSheet } from '@/components/modals/DailyReadinessSheet';
import { ExerciseLogModal } from '@/components/modals/ExerciseLogModal';
import { LocationSwitcherModal } from '@/components/modals/LocationSwitcherModal';
import { ProgressionRulesModal } from '@/components/modals/ProgressionRulesModal';
import { Button, Card, Pill } from '@/components/ui';
import { ExerciseCard } from '@/components/workout/ExerciseCard';
import { LOCATION_META } from '@/data/metadata';
import { useRecovery } from '@/hooks/useRecovery';
import { useWeeklyProgress } from '@/hooks/useWeeklyProgress';
import type { DailyReadinessRating, LocationId } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { formatDurationCompact, getLocalDateISO, getTimeOfDayGreeting } from '@/utils/dateUtils';
import { triggerHaptic } from '@/utils/haptics';

function LocationIcon({ locationId }: { locationId: LocationId }) {
  switch (locationId) {
    case 'hotel':
      return <Building2 className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'home':
      return <Home className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'no_equipment':
      return <PersonStanding className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'gym':
    default:
      return <Dumbbell className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

export function WorkoutView() {
  const navigate = useNavigate();
  const activeWorkout = useWorkoutStore((s) => s.activeWorkout);
  const plan = useWorkoutStore((s) => s.plan);
  const restTimer = useWorkoutStore((s) => s.restTimer);
  const dailyReadinessByDate = useWorkoutStore((s) => s.dailyReadinessByDate);
  const setDailyReadinessRating = useWorkoutStore((s) => s.setDailyReadinessRating);
  const startWorkout = useWorkoutStore((s) => s.startWorkout);
  const toggleSetCompleteQuick = useWorkoutStore((s) => s.toggleSetCompleteQuick);
  const completeWorkout = useWorkoutStore((s) => s.completeWorkout);
  const regenerateWorkout = useWorkoutStore((s) => s.regenerateWorkout);
  const openRestTimer = useWorkoutStore((s) => s.openRestTimer);
  const pauseRestTimer = useWorkoutStore((s) => s.pauseRestTimer);
  const adjustRestTimer = useWorkoutStore((s) => s.adjustRestTimer);
  const openPlateCalc = useWorkoutStore((s) => s.openPlateCalc);

  const weekly = useWeeklyProgress();
  const recovery = useRecovery();

  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [locationSheetOpen, setLocationSheetOpen] = useState(false);
  const [rulesSheetOpen, setRulesSheetOpen] = useState(false);
  const [checkInMode, setCheckInMode] = useState<'pre_workout' | 'override' | null>(null);
  const isCompletingRef = useRef(false);

  const todayISO = getLocalDateISO();
  const loggedReadinessToday = dailyReadinessByDate?.[todayISO];
  const currentReadinessRating: DailyReadinessRating = loggedReadinessToday ?? 3;

  const selectedExercise = useMemo(
    () => activeWorkout.exercises.find((e) => e.instanceId === selectedInstanceId) ?? null,
    [activeWorkout.exercises, selectedInstanceId],
  );

  const nextExerciseAfterSelected = useMemo(() => {
    if (!selectedInstanceId) return null;
    const idx = activeWorkout.exercises.findIndex((e) => e.instanceId === selectedInstanceId);
    if (idx === -1) return null;
    const after = activeWorkout.exercises.slice(idx + 1).find((e) => e.sets.some((s) => !s.completed));
    if (after) return after;
    return (
      activeWorkout.exercises.find(
        (e) => e.instanceId !== selectedInstanceId && e.sets.some((s) => !s.completed),
      ) ?? null
    );
  }, [activeWorkout.exercises, selectedInstanceId]);

  const totalSets = activeWorkout.exercises.reduce((acc, ex) => acc + ex.sets.length, 0);
  const completedSets = activeWorkout.exercises.reduce(
    (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
    0,
  );
  const completedExercises = activeWorkout.exercises.filter((ex) =>
    ex.sets.every((s) => s.completed),
  ).length;
  const hasProgress = completedSets > 0;
  const allComplete = totalSets > 0 && completedSets === totalSets;

  const firstWeighted = activeWorkout.exercises.find((e) => e.targetWeightLb > 0);
  const locationInfo = LOCATION_META[activeWorkout.locationId];
  const greeting = getTimeOfDayGreeting();

  const finishCurrentWorkout = () => {
    if (isCompletingRef.current) return;
    isCompletingRef.current = true;
    try {
      const saved = completeWorkout(activeWorkout.id);
      if (saved) {
        navigate('/recovery');
      }
    } finally {
      isCompletingRef.current = false;
    }
  };

  const isSessionInProgress = Boolean(activeWorkout.startedAt) || hasProgress;

  const openFirstIncompleteExercise = (workout = activeWorkout) => {
    const nextIncomplete = workout.exercises.find((ex) => ex.sets.some((s) => !s.completed));
    if (nextIncomplete) {
      setSelectedInstanceId(nextIncomplete.instanceId);
    }
  };

  const handlePrimaryCta = () => {
    triggerHaptic('medium');
    if (allComplete) {
      triggerHaptic('success');
      finishCurrentWorkout();
      return;
    }

    // Intercept fresh (unstarted) sessions with a 1-tap readiness check-in; never block resuming sessions
    if (!isSessionInProgress) {
      setCheckInMode('pre_workout');
      return;
    }

    if (!activeWorkout.startedAt) {
      startWorkout();
    }
    openFirstIncompleteExercise();
  };

  const handleCheckInSelect = (rating: DailyReadinessRating) => {
    if (checkInMode === 'pre_workout') {
      // Single atomic update: persists rating, regenerates unstarted workout preserving focusOverride, and starts session
      setCheckInMode(null);
      setDailyReadinessRating(rating, todayISO, { startSession: true });
      openFirstIncompleteExercise(useWorkoutStore.getState().activeWorkout);
      return;
    }

    setCheckInMode(null);
    setDailyReadinessRating(rating, todayISO);
  };

  const handleFinishEarly = () => {
    triggerHaptic('success');
    finishCurrentWorkout();
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-5 pb-32 md:pb-12">
      {/* Standing / Between-Sets High-Legibility Rest Banner */}
      {restTimer.isRunning && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-coral/35 bg-coral-muted px-4 py-3 shadow-card">
          <button
            type="button"
            onClick={() => openRestTimer()}
            className="flex items-center gap-3 text-left min-w-0 flex-1"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-coral text-white">
              <Timer className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-lavender-bright">
                Rest Timer Active
              </p>
              <p className="text-[22px] font-bold leading-none text-white tabular-nums mt-0.5">
                {formatDurationCompact(restTimer.remainingSeconds)}
              </p>
            </div>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                adjustRestTimer(15);
              }}
              className="min-h-[40px] rounded-xl border border-white/15 bg-surface px-3 text-xs font-semibold text-white hover:bg-surface-elevated transition"
            >
              +15s
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                pauseRestTimer();
              }}
              aria-label="Pause rest timer"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-surface text-white hover:bg-surface-elevated transition"
            >
              <Pause className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Greeting & Weekly Day Subtitle */}
      <div className="flex items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-white leading-tight">
            {greeting}
          </h1>
          <p className="mt-1 text-[14px] text-lavender">
            Day {weekly.currentDayNumber} of {weekly.trainingFrequency}
            {activeWorkout.startedAt && (
              <span className="ml-2 inline-flex items-center gap-1.5 text-sun font-medium">
                · Session active
              </span>
            )}
          </p>
        </div>

        <Pill
          tone="neutral"
          onClick={() => {
            triggerHaptic('light');
            regenerateWorkout();
          }}
          className="border-white/[0.08] bg-surface px-3.5 text-xs hover:border-white/20"
          title="Generate a fresh variation for today"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Swap plan</span>
        </Pill>
      </div>

      {/* Responsive layout: single-column mobile-first, balanced 2-col on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Workout Card */}
        <Card
          as="section"
          aria-label="Today's generated workout"
          className="lg:col-span-8"
        >
          {/* Workout Header Row */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[22px] font-bold tracking-tight text-white">
                {activeWorkout.title}
              </h2>
              <p className="mt-1 text-[13px] text-lavender">
                ≈ {activeWorkout.estimatedMinutes} min · {activeWorkout.exercises.length} exercises ·{' '}
                {locationInfo.label}
              </p>
            </div>

            {/* Workout Header Action Pills (Daily Feeling Override + 1-tap Location Switcher) */}
            <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
              <Pill
                tone={loggedReadinessToday ? 'moderate' : 'neutral'}
                onClick={() => {
                  triggerHaptic('light');
                  setCheckInMode('override');
                }}
                aria-label={`Daily readiness feeling: ${currentReadinessRating} out of 5. Tap to adjust.`}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Feeling: {currentReadinessRating}/5</span>
              </Pill>

              <Pill
                tone="neutral"
                onClick={() => {
                  triggerHaptic('light');
                  setLocationSheetOpen(true);
                }}
                className="px-3.5 text-[13px] text-white hover:border-coral/50"
                aria-label={`Current location: ${locationInfo.label}. Tap to switch location or equipment.`}
              >
                <LocationIcon locationId={activeWorkout.locationId} />
                <span>{locationInfo.shortLabel}</span>
              </Pill>
            </div>
          </div>

          {/* Adaptive Coach Callout Banner (tap to inspect progression rules) */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setRulesSheetOpen(true);
            }}
            className="mt-4 w-full flex items-center justify-between gap-3 rounded-2xl border border-sun/15 bg-surface-warm/70 px-3.5 py-3 text-left hover:border-sun/35 active:scale-[0.99] transition"
          >
            <div className="flex items-start gap-3 min-w-0">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sun-soft text-sun">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-medium leading-snug text-white">
                  {activeWorkout.coachSummary}
                </p>
                <p className="mt-0.5 text-[12px] leading-snug text-lavender">
                  {activeWorkout.adaptationReason}
                </p>
              </div>
            </div>
            <ChevronRight className="h-4 w-4 shrink-0 text-sun/75" aria-hidden="true" />
          </button>

          {/* Session Progress Strip (appears once logging starts) */}
          {hasProgress && (
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-lavender mb-1.5">
                <span>
                  {completedExercises}/{activeWorkout.exercises.length} exercises · {completedSets}/
                  {totalSets} sets
                </span>
                <span className="text-sun font-medium">
                  {Math.round((completedSets / Math.max(1, totalSets)) * 100)}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className="h-full rounded-full bg-sun transition-all duration-300"
                  style={{ width: `${Math.round((completedSets / Math.max(1, totalSets)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Exercise List */}
          <div className="mt-4 space-y-2.5">
            {activeWorkout.exercises.map((exercise) => (
              <ExerciseCard
                key={exercise.instanceId}
                exercise={exercise}
                onOpen={(ex) => {
                  triggerHaptic('light');
                  setSelectedInstanceId(ex.instanceId);
                }}
                onQuickToggle={(id) => {
                  triggerHaptic('light');
                  toggleSetCompleteQuick(id);
                }}
              />
            ))}
          </div>
        </Card>

        {/* Desktop Side Panel (Session Controls & Context) */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-4 sticky top-24">
          <Card padding="none" className="p-5 space-y-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-lavender">
                Session Controls
              </p>
              <p className="mt-1 text-sm text-lavender-bright">
                Tap any movement to log reps, load, and effort, or start from the top.
              </p>
            </div>

            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={handlePrimaryCta}
            >
              {allComplete ? (
                <>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  <span>Finish & Save Workout</span>
                </>
              ) : activeWorkout.startedAt ? (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Log Next Exercise</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Start Workout</span>
                </>
              )}
            </Button>

            {hasProgress && !allComplete && (
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={handleFinishEarly}
                className="min-h-[44px] border-sun/30 bg-sun-soft text-sun hover:bg-sun/20 hover:border-sun/45 hover:text-sun"
              >
                Finish Workout ({completedSets} sets logged)
              </Button>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openRestTimer();
                }}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface-subtle px-3 py-2.5 text-[13px] font-medium text-white hover:border-white/20 transition"
              >
                <Timer className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>
                  {restTimer.isRunning
                    ? formatDurationCompact(restTimer.remainingSeconds)
                    : 'Rest Timer'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  openPlateCalc(firstWeighted?.targetWeightLb ?? 135);
                }}
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface-subtle px-3 py-2.5 text-[13px] font-medium text-white hover:border-white/20 transition"
              >
                <Disc className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
                <span>Plate Calc</span>
              </button>
            </div>
          </Card>

          {/* Recovery & Equipment Snapshot */}
          <Card padding="none" className="p-5 space-y-3 shadow-none">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">{recovery.headline}</span>
              <span className="text-xs font-semibold text-sun">{recovery.overallScore}%</span>
            </div>
            <p className="text-xs leading-relaxed text-lavender">{recovery.detail}</p>
            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-xs">
              <span className="text-lavender">
                Profile: <strong className="text-white font-medium">{locationInfo.label}</strong>
              </span>
              <button
                type="button"
                onClick={() => navigate('/plan')}
                className="text-coral font-medium hover:underline"
              >
                Edit ({plan.activeLocation === 'no_equipment' ? 'Bodyweight' : `${plan.locationEquipment[plan.activeLocation].length} items`})
              </button>
            </div>
          </Card>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Gym Controls */}
      <div className="fixed inset-x-0 bottom-0 z-20 lg:hidden bg-gradient-to-t from-canvas via-canvas/95 to-canvas/0 pt-6 pb-safe-or-4 px-4">
        <div className="mx-auto max-w-lg space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                openRestTimer();
              }}
              className={`flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-[14px] font-medium transition active:scale-[0.98] ${
                restTimer.isRunning
                  ? 'border-coral/40 bg-coral-muted text-white'
                  : 'border-white/[0.08] bg-surface text-white hover:border-white/20'
              }`}
            >
              <Timer className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
              <span>
                {restTimer.isRunning
                  ? `Rest ${formatDurationCompact(restTimer.remainingSeconds)}`
                  : 'Rest Timer'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                openPlateCalc(firstWeighted?.targetWeightLb ?? 135);
              }}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/[0.08] bg-surface px-4 py-2.5 text-[14px] font-medium text-white hover:border-white/20 active:scale-[0.98] transition"
            >
              <Disc className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
              <span>Plate Calc</span>
            </button>
          </div>

          <div className="flex gap-2">
            <Button
              variant="primary"
              size="lg"
              onClick={handlePrimaryCta}
              className="flex-1 min-h-[54px] text-[16px]"
            >
              {allComplete ? (
                <>
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                  <span>Finish Workout</span>
                </>
              ) : activeWorkout.startedAt ? (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Continue Workout</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Start Workout</span>
                </>
              )}
            </Button>

            {hasProgress && !allComplete && (
              <Button
                variant="secondary"
                size="md"
                onClick={handleFinishEarly}
                className="min-h-[54px] shrink-0 border-sun/35 bg-surface text-sun hover:bg-sun-soft hover:border-sun/50 hover:text-sun"
              >
                Finish
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Exercise Logging, How-to & Effort Feedback Sheet */}
      {selectedExercise && (
        <ExerciseLogModal
          exercise={selectedExercise}
          nextExerciseName={nextExerciseAfterSelected?.name}
          onAdvanceNext={
            nextExerciseAfterSelected
              ? () => setSelectedInstanceId(nextExerciseAfterSelected.instanceId)
              : undefined
          }
          onClose={() => setSelectedInstanceId(null)}
        />
      )}

      {/* Quick Location Switcher Sheet */}
      <LocationSwitcherModal
        isOpen={locationSheetOpen}
        onClose={() => setLocationSheetOpen(false)}
      />

      {/* Pre-Workout & Mid-Session Daily Readiness Check-In Sheet */}
      <DailyReadinessSheet
        isOpen={checkInMode !== null}
        mode={checkInMode ?? 'override'}
        currentRating={currentReadinessRating}
        hasLoggedRatingToday={Boolean(loggedReadinessToday)}
        isSessionActive={isSessionInProgress}
        onSelect={handleCheckInSelect}
        onClose={() => setCheckInMode(null)}
      />

      {/* Transparent Progression Rules & Queued Targets Sheet */}
      <ProgressionRulesModal
        isOpen={rulesSheetOpen}
        onClose={() => setRulesSheetOpen(false)}
      />
    </div>
  );
}
