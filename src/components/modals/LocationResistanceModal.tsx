import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import {
  BAND_LEVEL_OPTIONS,
  formatResistanceConfig,
  getDefaultResistanceConfig,
  STANDARD_CATALOG_MAP,
  WEIGHT_OPTIONS_LB,
} from '@/data/equipmentCatalog';
import { LOCATION_META } from '@/data/metadata';
import type {
  BandResistanceLevel,
  LocationInventoryAssignment,
  LocationResistanceConfig,
} from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';

interface LocationResistanceModalProps {
  assignment: LocationInventoryAssignment | null;
  label: string;
  onSave: (
    assignmentId: string,
    configNote: string,
    resistanceConfig?: LocationResistanceConfig,
  ) => void;
  onClose: () => void;
}

const DUMBBELL_PRESETS = [
  { label: '5–50 lb', max: 50 },
  { label: '5–75 lb', max: 75 },
  { label: '5–100 lb', max: 100 },
  { label: '5–120 lb', max: 120 },
] as const;

export function LocationResistanceModal({
  assignment,
  label,
  onSave,
  onClose,
}: LocationResistanceModalProps) {
  const catalogItem = assignment ? STANDARD_CATALOG_MAP[assignment.equipmentId] : undefined;
  const resistanceKind = assignment?.resistanceConfig?.kind ?? catalogItem?.resistanceKind;

  const [selectedWeights, setSelectedWeights] = useState<number[]>([]);
  const [selectedBands, setSelectedBands] = useState<BandResistanceLevel[]>([]);
  const [customNote, setCustomNote] = useState('');

  useEffect(() => {
    if (!assignment) return;
    const existing =
      assignment.resistanceConfig ??
      getDefaultResistanceConfig(assignment.locationId, assignment.equipmentId);

    setSelectedWeights(existing?.weightsLb ?? []);
    setSelectedBands(existing?.bandLevels ?? []);
    // Only prefill custom note if it differs from the auto-formatted summary
    const autoSummary = formatResistanceConfig(existing);
    setCustomNote(
      assignment.configNote && assignment.configNote !== autoSummary ? assignment.configNote : '',
    );
  }, [assignment]);

  if (!assignment) return null;

  const locLabel = LOCATION_META[assignment.locationId].label;
  const availableWeightChoices =
    WEIGHT_OPTIONS_LB[assignment.equipmentId] ?? WEIGHT_OPTIONS_LB.default;

  const toggleWeight = (w: number) => {
    triggerHaptic('light');
    setSelectedWeights((prev) =>
      prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w].sort((a, b) => a - b),
    );
  };

  const toggleBand = (level: BandResistanceLevel) => {
    triggerHaptic('light');
    setSelectedBands((prev) =>
      prev.includes(level) ? prev.filter((x) => x !== level) : [...prev, level],
    );
  };

  const buildNextConfig = (): LocationResistanceConfig | undefined => {
    if (!resistanceKind) return undefined;

    if (resistanceKind === 'band_levels') {
      return {
        kind: 'band_levels',
        bandLevels: selectedBands,
      };
    }

    const sorted = [...selectedWeights].sort((a, b) => a - b);
    if (resistanceKind === 'plates_lb') {
      return {
        kind: 'plates_lb',
        weightsLb: sorted,
      };
    }

    return {
      kind: 'weights_lb',
      weightsLb: sorted,
      minWeightLb: sorted.length > 0 ? sorted[0] : undefined,
      maxWeightLb: sorted.length > 0 ? sorted[sorted.length - 1] : undefined,
    };
  };

  const previewConfig = buildNextConfig();
  const previewText = customNote.trim() || formatResistanceConfig(previewConfig) || 'Standard';

  const handleSave = () => {
    triggerHaptic('success');
    onSave(assignment.id, customNote.trim(), previewConfig);
    onClose();
  };

  return (
    <BottomSheet
      isOpen
      onClose={onClose}
      title={`${label} at ${locLabel}`}
      subtitle="Saved independently for this location only"
      maxWidthClass="sm:max-w-[480px]"
    >
      <div className="space-y-4">
        {/* Weights / Dumbbells / Kettlebells / Medicine Ball */}
        {resistanceKind === 'weights_lb' && (
          <div className="space-y-3">
            {assignment.equipmentId === 'dumbbells' && (
              <div>
                <p className="text-xs font-medium text-lavender mb-1.5">Quick Range Presets</p>
                <div className="grid grid-cols-4 gap-2">
                  {DUMBBELL_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedWeights(
                          WEIGHT_OPTIONS_LB.dumbbells.filter((w) => w <= preset.max),
                        );
                      }}
                      className="min-h-[38px] rounded-xl border border-white/10 bg-surface-subtle text-xs font-semibold text-white hover:border-coral/50 transition"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs text-lavender mb-2">
                <span>Available Weights (lb)</span>
                <span className="text-sun font-medium tabular-nums">
                  {selectedWeights.length} selected
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {availableWeightChoices.map((w) => {
                  const active = selectedWeights.includes(w);
                  return (
                    <button
                      key={w}
                      type="button"
                      onClick={() => toggleWeight(w)}
                      className={`min-h-[40px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                        active
                          ? 'border-sun/45 bg-sun-soft text-sun'
                          : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
                      }`}
                    >
                      {w}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Weight Plates */}
        {resistanceKind === 'plates_lb' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-lavender">
              <span>Available Plate Denominations (lb)</span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedWeights([2.5, 5, 10, 25, 35, 45]);
                }}
                className="text-sun hover:underline"
              >
                Standard set
              </button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {WEIGHT_OPTIONS_LB.plates.map((w) => {
                const active = selectedWeights.includes(w);
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => toggleWeight(w)}
                    className={`min-h-[44px] rounded-xl border text-xs font-semibold tabular-nums transition ${
                      active
                        ? 'border-sun/45 bg-sun-soft text-sun'
                        : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
                    }`}
                  >
                    {w} lb
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Resistance Band Levels */}
        {resistanceKind === 'band_levels' && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-lavender">Available Band Resistance Levels</p>
            <div className="space-y-2">
              {BAND_LEVEL_OPTIONS.map((opt) => {
                const active = selectedBands.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="checkbox"
                    aria-checked={active}
                    onClick={() => toggleBand(opt.id)}
                    className={`w-full flex items-center justify-between rounded-xl border px-3.5 py-3 text-left transition ${
                      active
                        ? 'border-sun/40 bg-sun-soft text-white'
                        : 'border-white/[0.07] bg-surface-subtle text-lavender hover:text-white'
                    }`}
                  >
                    <span className="text-sm font-medium">{opt.label}</span>
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full ${
                        active ? 'bg-sun text-canvas' : 'border border-white/25'
                      }`}
                    >
                      {active && <Check className="h-3 w-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional Location-Specific Note */}
        <div>
          <label
            htmlFor="location-resistance-note"
            className="block text-xs font-medium text-lavender mb-1.5"
          >
            {resistanceKind ? 'Custom Note Override (optional)' : `Configuration at ${locLabel}`}
          </label>
          <input
            id="location-resistance-note"
            type="text"
            maxLength={100}
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            placeholder={
              resistanceKind
                ? `Auto: ${formatResistanceConfig(previewConfig) ?? 'Select options above'}`
                : 'e.g. 200 lb pin stack, adjustable bench'
            }
            className="w-full min-h-[44px] rounded-xl border border-white/10 bg-surface-subtle px-3.5 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between rounded-xl bg-surface-subtle/70 border border-white/[0.06] px-3.5 py-2.5 text-xs">
          <span className="text-lavender">Saved summary:</span>
          <span className="font-semibold text-white truncate max-w-[230px]">{previewText}</span>
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="w-full min-h-[48px] rounded-full bg-coral text-sm font-semibold text-white shadow-coral hover:bg-coral-hover transition"
        >
          Save {locLabel} Config
        </button>
      </div>
    </BottomSheet>
  );
}
