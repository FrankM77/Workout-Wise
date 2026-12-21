import { useState } from 'react';
import { Calendar, ChevronRight, Leaf } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BodyMap } from '@/components/recovery/BodyMap';
import { StatusIndicator } from '@/components/ui/StatusIndicator';
import { useRecovery } from '@/hooks/useRecovery';
import type { MuscleGroupId } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';

export function RecoveryView() {
  const navigate = useNavigate();
  const recovery = useRecovery();
  const activeWorkout = useWorkoutStore((s) => s.activeWorkout);
  const regenerateWorkout = useWorkoutStore((s) => s.regenerateWorkout);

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
        <section
          aria-label="Front and back muscle readiness map"
          className="lg:col-span-7 rounded-[24px] bg-surface border border-white/[0.06] p-4 sm:p-6 shadow-card"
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
                    'linear-gradient(90deg, #67c873 0%, #a4d161 30%, #e5d46e 55%, #ec8e4b 78%, #e65a5a 100%)',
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
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-subtle border border-white/[0.06] px-4 py-3">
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
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right Column: Summary, Next Step & Accessible Label Breakdown */}
        <div className="lg:col-span-5 space-y-4">
          {/* Warm Recovery Summary Card (matches mockup) */}
          <section
            aria-label="Recovery summary"
            className="rounded-[22px] border border-sun/20 bg-surface-warm p-4 sm:p-5 flex items-start gap-3.5"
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
            className="w-full rounded-[22px] border border-white/[0.07] bg-surface p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:border-coral/40 active:scale-[0.99] transition"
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
          <section
            aria-label="Muscle group readiness breakdown"
            className="rounded-[22px] border border-white/[0.06] bg-surface p-4 sm:p-5"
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
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left transition ${
                      isSelected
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
          </section>
        </div>
      </div>
    </div>
  );
}
