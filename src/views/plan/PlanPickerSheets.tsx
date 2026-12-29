import { Check } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  DURATION_OPTIONS,
  EXPERIENCE_OPTIONS,
  FORMAT_OPTIONS,
  FREQUENCY_OPTIONS,
  GOAL_OPTIONS,
  LIMITATION_OPTIONS,
} from '@/data/metadata';
import type { LimitationId, PlanSettings } from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';
import type { PlanPickerType } from '@/views/plan/usePlanViewState';

interface PlanPickerSheetsProps {
  activePicker: PlanPickerType;
  plan: PlanSettings;
  onUpdatePlan: (patch: Partial<PlanSettings>) => void;
  onToggleLimitation: (id: LimitationId) => void;
  onClose: () => void;
}

export function PlanPickerSheets({
  activePicker,
  plan,
  onUpdatePlan,
  onToggleLimitation,
  onClose,
}: PlanPickerSheetsProps) {
  return (
    <>
      <BottomSheet
        isOpen={activePicker === 'goal'}
        onClose={onClose}
        title="Training Goal"
        subtitle="Adjusts target rep ranges, rest periods, and progression style."
      >
        <div className="space-y-2">
          {GOAL_OPTIONS.map((opt) => {
            const active = plan.goal === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onUpdatePlan({ goal: opt.id });
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-coral bg-coral-muted'
                    : 'border-white/[0.07] bg-surface-subtle hover:border-white/20'
                }`}
              >
                <div>
                  <p className="text-[15px] font-semibold text-white">{opt.label}</p>
                  <p className="mt-0.5 text-xs text-lavender">{opt.description}</p>
                </div>
                {active && (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-coral text-white">
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activePicker === 'limitations'}
        onClose={onClose}
        title="Injuries & Limitations"
        subtitle="Selected areas automatically filter out aggravating movements."
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onUpdatePlan({ limitations: [] });
            }}
            className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
              plan.limitations.length === 0
                ? 'border-coral bg-coral-muted'
                : 'border-white/[0.07] bg-surface-subtle hover:border-white/20'
            }`}
          >
            <span className="text-[15px] font-semibold text-white">None — Full Exercise Pool</span>
            {plan.limitations.length === 0 && (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-coral text-white">
                <Check className="h-3.5 w-3.5 stroke-[3]" />
              </span>
            )}
          </button>

          {LIMITATION_OPTIONS.map((opt) => {
            const active = plan.limitations.includes(opt.id);
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onToggleLimitation(opt.id)}
                className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? 'border-coral bg-coral-muted'
                    : 'border-white/[0.07] bg-surface-subtle hover:border-white/20'
                }`}
              >
                <div>
                  <p className="text-[15px] font-semibold text-white">{opt.label}</p>
                  <p className="mt-0.5 text-xs text-lavender">{opt.detail}</p>
                </div>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${
                    active ? 'bg-sun text-canvas' : 'border border-white/25'
                  }`}
                >
                  {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onClose}
            className="mt-3 w-full min-h-[48px] rounded-full bg-coral py-3 text-sm font-semibold text-white"
          >
            Done
          </button>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activePicker === 'frequency'}
        onClose={onClose}
        title="Training Frequency"
        subtitle="Sets your weekly training goal in History and session pacing."
      >
        <div className="grid grid-cols-1 gap-2">
          {FREQUENCY_OPTIONS.map((days) => {
            const active = plan.trainingFrequency === days;
            return (
              <button
                key={days}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onUpdatePlan({ trainingFrequency: days });
                  onClose();
                }}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3.5 text-left transition ${
                  active
                    ? 'border-coral bg-coral-muted text-white'
                    : 'border-white/[0.07] bg-surface-subtle text-lavender-bright hover:border-white/20'
                }`}
              >
                <span className="text-[15px] font-semibold text-white">{days} days / week</span>
                {active && <Check className="h-4 w-4 text-coral stroke-[3]" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activePicker === 'duration'}
        onClose={onClose}
        title="Workout Duration"
        subtitle="Controls exercise count and working set volume."
      >
        <div className="grid grid-cols-1 gap-2">
          {DURATION_OPTIONS.map((mins) => {
            const active = plan.durationMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onUpdatePlan({ durationMinutes: mins });
                  onClose();
                }}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3.5 text-left transition ${
                  active
                    ? 'border-coral bg-coral-muted text-white'
                    : 'border-white/[0.07] bg-surface-subtle text-lavender-bright hover:border-white/20'
                }`}
              >
                <span className="text-[15px] font-semibold text-white">≈ {mins} min</span>
                {active && <Check className="h-4 w-4 text-coral stroke-[3]" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activePicker === 'experience'}
        onClose={onClose}
        title="Lifting Experience"
        subtitle="Calibrates baseline loading, volume, and technical complexity."
      >
        <div className="space-y-2">
          {EXPERIENCE_OPTIONS.map((opt) => {
            const active = plan.experience === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onUpdatePlan({ experience: opt.id });
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-coral bg-coral-muted'
                    : 'border-white/[0.07] bg-surface-subtle hover:border-white/20'
                }`}
              >
                <div>
                  <p className="text-[15px] font-semibold text-white">{opt.label}</p>
                  <p className="mt-0.5 text-xs text-lavender">{opt.description}</p>
                </div>
                {active && <Check className="h-4 w-4 text-coral stroke-[3] shrink-0" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activePicker === 'format'}
        onClose={onClose}
        title="Workout Format"
        subtitle="Guides how sessions rotate alongside your muscle readiness."
      >
        <div className="space-y-2">
          {FORMAT_OPTIONS.map((opt) => {
            const active = plan.workoutFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onUpdatePlan({ workoutFormat: opt.id });
                  onClose();
                }}
                className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-coral bg-coral-muted'
                    : 'border-white/[0.07] bg-surface-subtle hover:border-white/20'
                }`}
              >
                <div>
                  <p className="text-[15px] font-semibold text-white">{opt.label}</p>
                  <p className="mt-0.5 text-xs text-lavender">{opt.description}</p>
                </div>
                {active && <Check className="h-4 w-4 text-coral stroke-[3] shrink-0" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>
    </>
  );
}
