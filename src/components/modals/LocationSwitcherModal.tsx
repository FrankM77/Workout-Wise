import {
  Building2,
  Check,
  ChevronRight,
  Dumbbell,
  Home,
  PersonStanding,
  SlidersHorizontal,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { EQUIPMENT_LABELS, LOCATION_META, LOCATION_ORDER } from '@/data/metadata';
import type { LocationId } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';

interface LocationSwitcherModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function LocationBadgeIcon({ id }: { id: LocationId }) {
  switch (id) {
    case 'hotel':
      return <Building2 className="h-5 w-5" aria-hidden="true" />;
    case 'home':
      return <Home className="h-5 w-5" aria-hidden="true" />;
    case 'no_equipment':
      return <PersonStanding className="h-5 w-5" aria-hidden="true" />;
    case 'gym':
    default:
      return <Dumbbell className="h-5 w-5" aria-hidden="true" />;
  }
}

export function LocationSwitcherModal({ isOpen, onClose }: LocationSwitcherModalProps) {
  const navigate = useNavigate();
  const plan = useWorkoutStore((s) => s.plan);
  const setActiveLocation = useWorkoutStore((s) => s.setActiveLocation);

  const handleSelect = (locId: LocationId) => {
    triggerHaptic('medium');
    setActiveLocation(locId);
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Switch Workout Location"
      subtitle="Today’s workout regenerates using only equipment available here"
    >
      <div className="space-y-2.5">
        {LOCATION_ORDER.map((locId) => {
          const meta = LOCATION_META[locId];
          const isActive = plan.activeLocation === locId;
          const stdGear = plan.locationEquipment[locId] ?? [];
          const customGear = plan.customEquipmentByLocation?.[locId] ?? [];

          const gearPreview =
            locId === 'no_equipment'
              ? 'Bodyweight & calisthenics only'
              : [
                  ...stdGear.map((id) => EQUIPMENT_LABELS[id]),
                  ...customGear,
                ]
                  .slice(0, 4)
                  .join(', ') +
                (stdGear.length + customGear.length > 4
                  ? ` +${stdGear.length + customGear.length - 4}`
                  : '');

          return (
            <button
              key={locId}
              type="button"
              onClick={() => handleSelect(locId)}
              className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-4 min-h-[76px] text-left transition active:scale-[0.99] ${
                isActive
                  ? 'border-coral bg-coral-muted'
                  : 'border-white/[0.07] bg-surface-subtle hover:border-white/20'
              }`}
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <span
                  className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isActive ? 'bg-coral text-white' : 'bg-surface-elevated text-lavender-bright'
                  }`}
                >
                  <LocationBadgeIcon id={locId} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-semibold text-white">{meta.label}</span>
                    {isActive && (
                      <span className="rounded-full bg-coral/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-lavender truncate">{gearPreview || 'No equipment selected'}</p>
                </div>
              </div>

              {isActive ? (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sun text-canvas">
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </span>
              ) : (
                <ChevronRight className="h-4.5 w-4.5 shrink-0 text-lavender/60" />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
            navigate('/plan');
          }}
          className="mt-2 w-full flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/10 bg-surface-elevated text-sm font-medium text-white hover:border-white/25 transition"
        >
          <SlidersHorizontal className="h-4 w-4 text-sun" aria-hidden="true" />
          <span>Edit Equipment Inventory in Plan</span>
        </button>
      </div>
    </BottomSheet>
  );
}
