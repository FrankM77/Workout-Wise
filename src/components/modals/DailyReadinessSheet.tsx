import { Button } from '@/components/ui';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { formatReadinessAdjustmentPct } from '@/engine/recoveryEngine';
import type { DailyReadinessRating } from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';

const DAILY_CHECKIN_OPTIONS: Array<{
  rating: DailyReadinessRating;
  label: string;
}> = [
  { rating: 1, label: 'Drained' },
  { rating: 2, label: 'Low' },
  { rating: 3, label: 'Normal' },
  { rating: 4, label: 'Good' },
  { rating: 5, label: 'Fresh' },
];

interface DailyReadinessSheetProps {
  isOpen: boolean;
  mode: 'pre_workout' | 'override';
  currentRating: DailyReadinessRating;
  hasLoggedRatingToday: boolean;
  isSessionActive?: boolean;
  onSelect: (rating: DailyReadinessRating) => void;
  onClose: () => void;
}

export function DailyReadinessSheet({
  isOpen,
  mode,
  currentRating,
  hasLoggedRatingToday,
  isSessionActive = false,
  onSelect,
  onClose,
}: DailyReadinessSheetProps) {
  const isPreWorkout = mode === 'pre_workout';
  const title = isPreWorkout ? 'How are you feeling today?' : 'Daily Readiness Check-In';
  const subtitle = isPreWorkout
    ? 'Sleep, soreness & stress · scales today’s readiness by ±10%'
    : isSessionActive
      ? 'Updates your recovery estimate without changing logged sets'
      : 'Sleep, soreness & stress · scales readiness by ±10%';

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidthClass="sm:max-w-[460px]"
    >
      <div className="space-y-4">
        <div
          className="grid grid-cols-5 gap-2"
          role="radiogroup"
          aria-label="Daily readiness rating from 1 drained to 5 fresh"
        >
          {DAILY_CHECKIN_OPTIONS.map(({ rating, label }) => {
            const isSelected = currentRating === rating;
            const adjLabel = formatReadinessAdjustmentPct(rating);
            return (
              <button
                key={rating}
                type="button"
                role="radio"
                aria-checked={isSelected}
                onClick={() => {
                  triggerHaptic('medium');
                  onSelect(rating);
                }}
                className={`flex flex-col items-center justify-center rounded-2xl border py-3 px-1 min-h-[76px] transition active:scale-[0.97] ${
                  isSelected
                    ? 'border-coral bg-coral-muted text-white shadow-sm'
                    : 'border-white/[0.08] bg-surface-subtle text-lavender hover:border-white/20 hover:text-white'
                }`}
              >
                <span className="text-[16px] font-bold leading-none text-white">{rating}</span>
                <span className="mt-1 text-[11px] font-medium leading-tight">{label}</span>
                <span
                  className={`mt-1 text-[10px] font-semibold leading-none ${
                    isSelected ? 'text-sun' : 'text-lavender-dim'
                  }`}
                >
                  {adjLabel}
                </span>
              </button>
            );
          })}
        </div>

        {isPreWorkout ? (
          <Button
            variant="secondary"
            size="md"
            fullWidth
            onClick={() => {
              triggerHaptic('light');
              onSelect(hasLoggedRatingToday ? currentRating : 3);
            }}
            className="min-h-[48px]"
          >
            {hasLoggedRatingToday
              ? `Continue with ${currentRating}/5 (${formatReadinessAdjustmentPct(currentRating)})`
              : 'Skip / Continue (3/5 · Normal)'}
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="md"
            fullWidth
            onClick={() => {
              triggerHaptic('light');
              onClose();
            }}
          >
            Done
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
