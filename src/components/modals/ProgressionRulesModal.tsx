import { Sparkles, TrendingUp } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { EXERCISE_MAP } from '@/data/exercises';
import {
  EFFORT_PROGRESSION_RULES,
  RECOVERY_MODULATION_RULES,
} from '@/engine/progressionRules';
import { useWorkoutStore } from '@/stores/useWorkoutStore';

interface ProgressionRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProgressionRulesModal({ isOpen, onClose }: ProgressionRulesModalProps) {
  const progressions = useWorkoutStore((s) => s.progressions);
  const queuedItems = Object.values(progressions);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="How Workout Wise Adapts"
      subtitle="Transparent progression rules driven by effort, reps, and recovery"
      maxWidthClass="sm:max-w-[520px]"
    >
      <div className="space-y-5">
        {/* Live Next-Session Targets */}
        {queuedItems.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sun">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Your Active Target Adaptations</span>
            </div>
            <div className="space-y-2">
              {queuedItems.slice(0, 4).map((item) => {
                const def = EXERCISE_MAP[item.exerciseId];
                if (!def) return null;
                return (
                  <div
                    key={item.exerciseId}
                    className="rounded-xl border border-sun/20 bg-surface-warm/70 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-semibold text-white truncate">
                        {def.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-surface px-2.5 py-0.5 text-xs font-semibold text-sun tabular-nums">
                        {def.trackingType === 'weight_reps'
                          ? `${item.recommendedReps} @ ${item.recommendedWeightLb} lb`
                          : def.trackingType === 'timed'
                            ? `${item.recommendedReps} s`
                            : `${item.recommendedReps} reps`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-lavender leading-snug">{item.lastNote}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Rule 1: Effort Scale (0-10) */}
        <section className="space-y-2.5">
          <h3 className="text-sm font-semibold text-white">1. Effort Rating Rules (0–10 Scale)</h3>
          <p className="text-xs text-lavender leading-relaxed">
            Rated after the final set of each exercise. If logged reps fall 2+ reps below target,
            load is held automatically regardless of effort.
          </p>
          <div className="space-y-2">
            {EFFORT_PROGRESSION_RULES.map((rule) => (
              <div
                key={rule.effortRange}
                className="rounded-xl border border-white/[0.07] bg-surface-subtle px-3.5 py-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-coral tabular-nums">
                    {rule.effortRange} · {rule.label}
                  </span>
                </div>
                <p className="mt-1 text-[12.5px] text-white leading-snug">{rule.weightedRule}</p>
                <p className="mt-0.5 text-[11.5px] text-lavender">{rule.bodyweightRule}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Rule 2: Muscle Recovery Modulation */}
        <section className="space-y-2.5">
          <h3 className="text-sm font-semibold text-white">2. Muscle Readiness Modulation</h3>
          <div className="space-y-2">
            {RECOVERY_MODULATION_RULES.map((rule) => (
              <div
                key={rule.range}
                className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-surface-subtle px-3.5 py-2.5"
              >
                <span
                  className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: rule.color }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white tabular-nums">
                    {rule.range} · {rule.status}
                  </p>
                  <p className="mt-0.5 text-[12px] text-lavender leading-snug">{rule.effect}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="rounded-xl border border-white/[0.06] bg-surface-subtle/60 px-3.5 py-2.5 flex items-start gap-2 text-xs text-lavender">
          <Sparkles className="h-3.5 w-3.5 text-sun shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Every change applies live to your next generated session while keeping weights rounded
            to practical gym increments.
          </span>
        </div>
      </div>
    </BottomSheet>
  );
}
