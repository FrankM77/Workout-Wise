import { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';
import { BAR_WEIGHT_OPTIONS, calculatePlates } from '@/utils/plateCalc';

const QUICK_WEIGHTS = [95, 135, 185, 225, 275, 315] as const;

export function PlateCalcModal() {
  const isOpen = useWorkoutStore((s) => s.plateCalcOpen);
  const targetWeight = useWorkoutStore((s) => s.plateCalcWeightLb);
  const closePlateCalc = useWorkoutStore((s) => s.closePlateCalc);
  const setPlateCalcWeight = useWorkoutStore((s) => s.setPlateCalcWeight);

  const [barWeight, setBarWeight] = useState<number>(45);

  const breakdown = useMemo(
    () => calculatePlates(targetWeight, barWeight),
    [targetWeight, barWeight],
  );

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={closePlateCalc}
      title="Plate Calculator"
      subtitle="Exact plates per side for standard pound bars"
    >
      <div className="space-y-5">
        {/* Weight Stepper */}
        <div>
          <label htmlFor="plate-weight-input" className="block text-xs font-medium text-lavender mb-1.5">
            Target Total Weight (lb)
          </label>
          <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-surface-subtle p-1.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setPlateCalcWeight(Math.max(barWeight, targetWeight - 5));
              }}
              aria-label="Subtract 5 pounds"
              className="flex h-12 w-12 items-center justify-center rounded-xl text-lavender-bright hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
            >
              <Minus className="h-5 w-5" />
            </button>
            <div className="flex items-baseline gap-1">
              <input
                id="plate-weight-input"
                type="number"
                inputMode="decimal"
                value={targetWeight}
                onChange={(e) => setPlateCalcWeight(Number(e.target.value) || 0)}
                className="w-24 bg-transparent text-center text-[28px] font-bold text-white tabular-nums focus:outline-none"
              />
              <span className="text-sm font-medium text-lavender">lb</span>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setPlateCalcWeight(targetWeight + 5);
              }}
              aria-label="Add 5 pounds"
              className="flex h-12 w-12 items-center justify-center rounded-xl text-lavender-bright hover:bg-white/[0.06] hover:text-white active:scale-95 transition"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Quick presets */}
        <div className="grid grid-cols-6 gap-1.5">
          {QUICK_WEIGHTS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setPlateCalcWeight(w);
              }}
              className={`min-h-[36px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                targetWeight === w
                  ? 'border-coral bg-coral-muted text-white'
                  : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
              }`}
            >
              {w}
            </button>
          ))}
        </div>

        {/* Bar Selector */}
        <div>
          <p className="text-xs font-medium text-lavender mb-1.5">Barbell Weight</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {BAR_WEIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.weight}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setBarWeight(opt.weight);
                }}
                className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-medium transition ${
                  barWeight === opt.weight
                    ? 'border-sun/45 bg-sun-soft text-sun'
                    : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Visual Barbell Sleeve Diagram */}
        <div className="rounded-2xl border border-white/[0.07] bg-surface-subtle p-4">
          <div className="flex items-center justify-between text-xs text-lavender mb-3">
            <span>One Side Visual</span>
            <span className="font-semibold text-white tabular-nums">
              {breakdown.perSideWeight} lb / side
            </span>
          </div>

          <div className="flex items-center justify-center h-28 overflow-x-auto py-2">
            {/* Bar shaft */}
            <div className="h-3 w-12 rounded-l-full bg-[#6d6c80] shrink-0" />
            {/* Collar */}
            <div className="h-9 w-2.5 rounded-sm bg-[#8a899e] shrink-0 mr-1" />
            {/* Loaded plates */}
            <div className="flex items-center gap-1 shrink-0">
              {breakdown.perSidePlates.length === 0 ? (
                <span className="px-3 text-xs text-lavender">Bar only ({barWeight} lb)</span>
              ) : (
                breakdown.perSidePlates.map((plate, idx) => (
                  <div
                    key={`${plate.weight}-${idx}`}
                    style={{
                      backgroundColor: plate.color,
                      height: `${Math.round(plate.heightPct * 0.92)}px`,
                    }}
                    className="w-7 rounded-md flex items-center justify-center text-[10px] font-bold text-canvas shadow-sm border border-black/20"
                    title={`${plate.weight} lb plate`}
                  >
                    {plate.label}
                  </div>
                ))
              )}
            </div>
            {/* Remaining sleeve */}
            <div className="h-3 w-8 rounded-r-full bg-[#6d6c80] ml-1 shrink-0" />
          </div>

          {/* Text breakdown */}
          <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-1.5">
            {breakdown.plateCounts.length === 0 ? (
              <p className="text-xs text-lavender text-center">
                No plates needed — use the {barWeight} lb bar alone.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2 justify-center">
                {breakdown.plateCounts.map(({ plate, countPerSide }) => (
                  <span
                    key={plate.weight}
                    className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs font-medium text-white border border-white/[0.08]"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: plate.color }}
                      aria-hidden="true"
                    />
                    <span>
                      {countPerSide} × {plate.weight} lb
                    </span>
                  </span>
                ))}
              </div>
            )}

            {breakdown.remainderLb > 0 && (
              <p className="text-[11px] text-sun text-center">
                Closest standard load: {breakdown.achievableWeight} lb ({breakdown.remainderLb} lb
                under target)
              </p>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
