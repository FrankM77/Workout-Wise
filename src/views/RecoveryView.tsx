import { useState } from 'react';
import { Activity, Calendar, ChevronRight, Leaf } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { DailyReadinessSheet } from '@/components/modals/DailyReadinessSheet';
import { BodyMap } from '@/components/recovery/BodyMap';
import { Button, Card } from '@/components/ui';
import { StatusIndicator } from '@/components/ui/StatusIndicator';
import { formatReadinessAdjustmentPct } from '@/engine/recoveryEngine';
import { useRecovery } from '@/hooks/useRecovery';
import type { DailyReadinessRating, MuscleGroupId } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { getLocalDateISO } from '@/utils/dateUtils';
import { triggerHaptic } from '@/utils/haptics';

export function RecoveryView() {
  const navigate = useNavigate();
  const recovery = useRecovery();
  const activeWorkout = useWorkoutStore((s) => s.activeWorkout);
  const regenerateWorkout = useWorkoutStore((s) => s.regenerateWorkout);
  const dailyReadinessByDate = useWorkoutStore((s) => s.dailyReadinessByDate);
  const setDailyReadinessRating = useWorkoutStore((s) => s.setDailyReadinessRating);

  const todayISO = getLocalDateISO();
  const loggedRating = dailyReadinessByDate?.[todayISO];
  const activeRating: DailyReadinessRating = loggedRating ?? 3;
  const activeDeltaLabel = formatReadinessAdjustmentPct(activeRating);
  const isSessionInProgress =
    Boolean(activeWorkout.startedAt) ||
    activeWorkout.exercises.some((ex) => ex.sets.some((s) => s.completed));

  const [checkInSheetOpen, setCheckInSheetOpen] = useState(false);

  const defaultSelected: MuscleGroupId =
    recovery.fatiguedMuscles[0]?.muscleId ?? 'chest';
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroupId>(defaultSelected);

  const inspected = recovery.muscles[selectedMuscle];
  const sortedMuscles = Object.values(recovery.muscles).sort(
    (a, b) => a.readinessPct - b.readinessPct,
  );

  const handleNextStep = () => {
    triggerHaptic('medium');
    if (activeWorkout.title !== recovery.recommendedFocus) {
      regenerateWorkout(recovery.recommendedFocus);
    }
    navigate('/');
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-5 pb-12">
      <div className="mb-5">
        <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-white">
          Muscle Readiness
        </h1>
        <p className="mt-1 text-[14px] text-lavender leading-relaxed">
          Estimated recovery for each muscle group based on your completed workouts.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Body Maps + Color Legend Card */}
        <Card
          as="section"
          padding="none"
          aria-label="Front and back muscle readiness map"
          className="lg:col-span-7 p-4 sm:p-6"
        >
          <BodyMap
            muscles={recovery.muscles}
            selectedMuscle={selectedMuscle}
            onSelectMuscle={(id) => {
              triggerHaptic('light');
              setSelectedMuscle(id);
            }}
          />

          {/* Readable Color Gradient Legend */}
          <div className="mt-5 pt-4 border-t border-white/[0.06]">
            <div className="flex items-center gap-3">
              <span className="text-xs font-medium text-lavender-bright shrink-0">Rested</span>
              <div
                className="h-3 flex-1 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, var(--color-readiness-fresh) 0%, var(--color-readiness-ready) 30%, var(--color-readiness-moderate) 55%, var(--color-readiness-recovering) 78%, var(--color-readiness-fatigued) 100%)',
                }}
                role="img"
                aria-label="Color scale from green for rested, through yellow and orange, to red for needs recovery"
              />
              <span className="text-xs font-medium text-lavender-bright text-right leading-tight shrink-0">
                Needs
                <br className="sm:hidden" /> recovery
              </span>
            </div>

            {/* Selected Muscle Inspector */}
            {inspected && (
              <Card
                variant="inset"
                padding="none"
                className="mt-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-semibold text-white">
                      {inspected.label}
                    </span>
                    <StatusIndicator
                      pct={inspected.readinessPct}
                      label={inspected.statusLabel}
                      tier={inspected.tier}
                      unitLabel="recovered"
                      compact
                    />
                  </div>
                  <p className="mt-1 text-xs text-lavender">
                    Last trained: {inspected.lastTrainedLabel}
                    {inspected.hoursUntilFull > 0
                      ? ` · Est. ~${inspected.hoursUntilFull}h to full recovery`
                      : ' · Primed for heavy work'}
                    {inspected.hardSets7d > 0
                      ? ` · ${inspected.hardSets7d} hard sets / 7d${inspected.volumePenaltyPct > 0
                        ? ` (-${inspected.volumePenaltyPct}% vol)`
                        : ''
                      }`
                      : ''}
                  </p>
                </div>
              </Card>
            )}
          </div>
        </Card>

        {/* Right Column: Compact Check-In Chip, Summary, Next Step & Accessible Label Breakdown */}
        <div className="lg:col-span-5 space-y-4">
          {/* Compact Read-Only Daily Check-In Summary Chip with subtle Edit trigger */}
          <Card
            padding="none"
            aria-label="Daily readiness check-in summary"
            className="rounded-2xl flex items-center justify-between gap-3 px-4 py-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Activity className="h-4 w-4 shrink-0 text-sun" aria-hidden="true" />
              <p className="text-[13px] text-lavender-bright truncate">
                <span className="font-medium text-white">Daily Check-In:</span>{' '}
                <span>
                  {activeRating}/5 ({activeDeltaLabel})
                </span>
                {!loggedRating && <span className="ml-1.5 text-xs text-lavender">· Default</span>}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                triggerHaptic('light');
                setCheckInSheetOpen(true);
              }}
              className="shrink-0 min-h-[34px] px-2.5 py-1 text-coral hover:bg-coral-muted hover:text-coral"
            >
              Edit
            </Button>
          </Card>

          {/* Warm Recovery Summary Card (matches mockup) */}
          <section
            aria-label="Recovery summary"
            className="rounded-card-compact border border-sun/20 bg-surface-warm p-4 sm:p-5 flex items-start gap-3.5"
          >
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sun-soft text-sun">
              <Leaf className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[16px] font-semibold text-white">{recovery.headline}</h2>
              <p className="mt-1 text-[13.5px] leading-relaxed text-lavender-bright">
                {recovery.detail}
              </p>
            </div>
          </section>

          {/* Next Step Action Card */}
          <button
            type="button"
            onClick={handleNextStep}
            className="w-full rounded-card-compact border border-white/[0.07] bg-surface p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:border-coral/40 active:scale-[0.99] transition"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-elevated text-lavender-bright">
                <Calendar className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-white">Next Step</p>
                <p className="text-[13px] text-lavender truncate">
                  Train {recovery.recommendedFocus} today
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-lavender" aria-hidden="true" />
          </button>

          {/* Accessible Text-Labeled Muscle Breakdown (never relies on color alone) */}
          <Card
            as="section"
            aria-label="Muscle group readiness breakdown"
            className="rounded-card-compact shadow-none"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-white">By Muscle Group</h2>
              <span className="text-xs text-lavender">Tap to inspect</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {sortedMuscles.map((item) => {
                const isSelected = selectedMuscle === item.muscleId;
                return (
                  <button
                    key={item.muscleId}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedMuscle(item.muscleId);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${isSelected
                      ? 'bg-surface-elevated border border-white/15'
                      : 'bg-surface-subtle/70 border border-transparent hover:border-white/[0.08]'
                      }`}
                  >
                    <span className="text-[13.5px] font-medium text-white">{item.label}</span>
                    <StatusIndicator
                      pct={item.readinessPct}
                      label={item.statusLabel}
                      tier={item.tier}
                      compact
                    />
                  </button>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
      <DailyReadinessSheet
        isOpen={checkInSheetOpen}
        mode="override"
        currentRating={activeRating}
        hasLoggedRatingToday={Boolean(loggedRating)}
        isSessionActive={isSessionInProgress}
        onSelect={(rating) => {
          setCheckInSheetOpen(false);
          setDailyReadinessRating(rating, todayISO);
        }}
        onClose={() => setCheckInSheetOpen(false)}
      />
    </div>
  );
}
