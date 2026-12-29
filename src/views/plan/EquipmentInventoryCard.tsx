import {
  Building2,
  Check,
  Dumbbell,
  Home,
  Info,
  Pencil,
  PersonStanding,
  Plus,
  Search,
} from 'lucide-react';
import { Button, Card, Pill } from '@/components/ui';
import {
  EQUIPMENT_CATEGORIES,
  getCategoryLabel,
  makeAssignmentId,
  STANDARD_EQUIPMENT_CATALOG,
} from '@/data/equipmentCatalog';
import { LOCATION_META, LOCATION_ORDER } from '@/data/metadata';
import type {
  CustomEquipmentItem,
  EquipmentCategoryId,
  LocationId,
  LocationInventoryAssignment,
  StandardEquipmentItem,
} from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';
import { BODYWEIGHT_SURFACE_SUGGESTIONS } from '@/views/plan/usePlanViewState';

function LocationCardIcon({ id }: { id: LocationId }) {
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

interface EquipmentInventoryCardProps {
  activeLocation: LocationId;
  activeLocationInfo: (typeof LOCATION_META)[LocationId];
  isNoEquipment: boolean;
  isSignedIn: boolean;
  activeAssignments: LocationInventoryAssignment[];
  bodyweightSurfaces: string[];
  filteredStandardCatalog: StandardEquipmentItem[];
  customEquipment: CustomEquipmentItem[];
  equipmentFilter: 'assigned' | 'all' | EquipmentCategoryId;
  equipmentSearch: string;
  onSelectLocation: (locId: LocationId) => void;
  onChangeFilter: (filter: 'assigned' | 'all' | EquipmentCategoryId) => void;
  onChangeSearch: (query: string) => void;
  onToggleStandardEquipment: (locationId: LocationId, equipmentId: string) => void;
  onEditAssignmentConfig: (assignment: LocationInventoryAssignment, label: string) => void;
  onAssignCustomToLocation: (
    locationId: Exclude<LocationId, 'no_equipment'>,
    equipmentId: string,
    specs?: string,
  ) => void;
  onUnassignCustomFromLocation: (
    locationId: Exclude<LocationId, 'no_equipment'>,
    equipmentId: string,
  ) => void;
  onAddSurface: (surface: string) => void;
  onRemoveSurface: (surface: string) => void;
  onOpenAddCustom: () => void;
  onOpenEditCustom: (item: CustomEquipmentItem) => void;
  onResetLocationDefaults: (locationId: LocationId) => void;
}

export function EquipmentInventoryCard({
  activeLocation,
  activeLocationInfo,
  isNoEquipment,
  isSignedIn,
  activeAssignments,
  bodyweightSurfaces,
  filteredStandardCatalog,
  customEquipment,
  equipmentFilter,
  equipmentSearch,
  onSelectLocation,
  onChangeFilter,
  onChangeSearch,
  onToggleStandardEquipment,
  onEditAssignmentConfig,
  onAssignCustomToLocation,
  onUnassignCustomFromLocation,
  onAddSurface,
  onRemoveSurface,
  onOpenAddCustom,
  onOpenEditCustom,
  onResetLocationDefaults,
}: EquipmentInventoryCardProps) {
  return (
    <section aria-label="Workout location and equipment" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-semibold text-white">Location</h2>
        <p className="inline-flex items-center gap-1.5 text-xs text-lavender">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Each location has its own independent equipment inventory.</span>
        </p>
      </div>

      {/* 4-Card Location Selector */}
      <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label="Training location">
        {LOCATION_ORDER.map((locId) => {
          const meta = LOCATION_META[locId];
          const isSelected = activeLocation === locId;
          return (
            <button
              key={locId}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                triggerHaptic('light');
                onSelectLocation(locId);
              }}
              className={`flex flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 min-h-[84px] text-center transition active:scale-[0.97] ${
                isSelected
                  ? 'border-coral bg-coral-muted text-white shadow-sm'
                  : 'border-white/[0.07] bg-surface text-lavender hover:border-white/20 hover:text-white'
              }`}
            >
              <LocationCardIcon id={locId} />
              <span className="text-[12px] sm:text-[13px] font-medium leading-tight">
                {meta.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* Equipment Inventory for Selected Location */}
      <Card className="rounded-card-compact shadow-none">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h3 className="text-[15px] font-semibold text-white">
              Equipment at {activeLocationInfo.label}
            </h3>
            <p className="text-xs text-lavender mt-0.5">{activeLocationInfo.description}</p>
          </div>
          <Pill
            tone="moderate"
            size="sm"
            className="bg-surface-subtle border-white/[0.08] py-1 text-sun"
          >
            {isNoEquipment ? 'Bodyweight constraint' : `${activeAssignments.length} assigned`}
          </Pill>
        </div>

        {isNoEquipment ? (
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-sun/20 bg-surface-warm/70 p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sun text-canvas">
                  <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">
                    Bodyweight & Calisthenics Mode
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-lavender-bright">
                    No equipment acts as a workout constraint—never an equipment item—ensuring
                    sessions rely strictly on bodyweight and calisthenics movements.
                  </p>
                </div>
              </div>
            </div>

            <div>
              <p className="text-xs font-medium text-lavender mb-2">
                Available Surfaces & Space
              </p>
              <div className="flex flex-wrap gap-2">
                {BODYWEIGHT_SURFACE_SUGGESTIONS.map((surface) => {
                  const active = bodyweightSurfaces.includes(surface);
                  return (
                    <button
                      key={surface}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        if (active) onRemoveSurface(surface);
                        else onAddSurface(surface);
                      }}
                      className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border-sun/35 bg-sun-soft text-sun'
                          : 'border-white/[0.08] bg-surface-subtle text-lavender hover:text-white'
                      }`}
                    >
                      {active && <Check className="h-3 w-3 stroke-[3]" aria-hidden="true" />}
                      <span>{surface}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Search & Category Filter Pills across standard equipment catalog */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-lavender"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={equipmentSearch}
                  onChange={(e) => onChangeSearch(e.target.value)}
                  placeholder={`Search ${STANDARD_EQUIPMENT_CATALOG.length} standard equipment items...`}
                  aria-label="Search standard equipment catalog"
                  className="w-full min-h-[42px] rounded-xl border border-white/10 bg-surface-subtle pl-9 pr-3.5 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
                />
              </div>

              {!equipmentSearch.trim() && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => onChangeFilter('assigned')}
                    className={`shrink-0 min-h-[34px] rounded-full border px-3 text-xs font-medium transition ${
                      equipmentFilter === 'assigned'
                        ? 'border-coral bg-coral-muted text-white'
                        : 'border-white/[0.08] bg-surface-subtle text-lavender hover:text-white'
                    }`}
                  >
                    Assigned (
                    {activeAssignments.filter((a) => a.equipmentType === 'standard').length})
                  </button>
                  {EQUIPMENT_CATEGORIES.filter((c) => c.id !== 'other').map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onChangeFilter(cat.id)}
                      className={`shrink-0 min-h-[34px] rounded-full border px-3 text-xs font-medium transition ${
                        equipmentFilter === cat.id
                          ? 'border-coral bg-coral-muted text-white'
                          : 'border-white/[0.08] bg-surface-subtle text-lavender hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onChangeFilter('all')}
                    className={`shrink-0 min-h-[34px] rounded-full border px-3 text-xs font-medium transition ${
                      equipmentFilter === 'all'
                        ? 'border-coral bg-coral-muted text-white'
                        : 'border-white/[0.08] bg-surface-subtle text-lavender hover:text-white'
                    }`}
                  >
                    All ({STANDARD_EQUIPMENT_CATALOG.length})
                  </button>
                </div>
              )}
            </div>

            {/* Standard Shared Equipment Catalog */}
            {filteredStandardCatalog.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 bg-surface-subtle/60 px-3.5 py-4 text-center text-xs text-lavender">
                {equipmentSearch.trim()
                  ? `No standard equipment matching "${equipmentSearch}".`
                  : `No standard items assigned to ${activeLocationInfo.label} yet — browse a category tab above to add gear.`}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-0.5">
                {filteredStandardCatalog.map((item) => {
                  const assignmentId = makeAssignmentId(
                    activeLocation as Exclude<LocationId, 'no_equipment'>,
                    'standard',
                    item.id,
                  );
                  const assignment = activeAssignments.find((a) => a.id === assignmentId);
                  const enabled = Boolean(assignment);
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 min-h-[54px] transition ${
                        enabled
                          ? 'border-white/15 bg-surface-elevated'
                          : 'border-white/[0.06] bg-surface-subtle'
                      }`}
                    >
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => {
                          triggerHaptic('light');
                          onToggleStandardEquipment(activeLocation, item.id);
                        }}
                        className="flex flex-1 items-center gap-2.5 text-left min-w-0"
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition ${
                            enabled
                              ? 'bg-sun text-canvas'
                              : 'border border-white/25 bg-transparent'
                          }`}
                          aria-hidden="true"
                        >
                          {enabled && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-[13.5px] font-medium truncate ${
                              enabled ? 'text-white' : 'text-lavender'
                            }`}
                          >
                            {item.label}
                          </p>
                          <p className="text-[11px] text-lavender-dim truncate">
                            {enabled && assignment?.configNote
                              ? assignment.configNote
                              : getCategoryLabel(item.category)}
                          </p>
                        </div>
                      </button>

                      {enabled && assignment && (
                        <button
                          type="button"
                          onClick={() => onEditAssignmentConfig(assignment, item.label)}
                          aria-label={`Configure ${item.label} weights or options at ${activeLocationInfo.label}`}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lavender hover:bg-white/[0.06] hover:text-white transition"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* User-Owned Custom Equipment Library */}
            <div className="pt-4 border-t border-white/[0.06] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-lavender-bright">
                    Custom Equipment
                  </p>
                  <p className="text-[11.5px] text-lavender mt-0.5">
                    Create your own gear and explicitly assign it to any location.
                  </p>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={onOpenAddCustom}
                  className="shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Custom</span>
                </Button>
              </div>

              {customEquipment.length === 0 ? (
                <p className="rounded-xl border border-dashed border-white/10 bg-surface-subtle/60 px-3.5 py-3 text-xs text-lavender">
                  No custom equipment added yet. Add items like a trap bar, gymnastic rings, or
                  specialty bands with photos and per-location specs.
                </p>
              ) : (
                <div className="space-y-2">
                  {customEquipment.map((item) => {
                    const loc = activeLocation as Exclude<LocationId, 'no_equipment'>;
                    const assignmentId = makeAssignmentId(loc, 'custom', item.id);
                    const assignment = activeAssignments.find((a) => a.id === assignmentId);
                    const assignedHere = Boolean(assignment);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3 transition ${
                          assignedHere
                            ? 'border-sun/30 bg-surface-elevated'
                            : 'border-white/[0.06] bg-surface-subtle'
                        }`}
                      >
                        <button
                          type="button"
                          role="switch"
                          aria-checked={assignedHere}
                          onClick={() => {
                            triggerHaptic('light');
                            if (assignedHere) {
                              onUnassignCustomFromLocation(loc, item.id);
                            } else {
                              onAssignCustomToLocation(loc, item.id, item.specs);
                            }
                          }}
                          className="flex flex-1 items-center gap-3 text-left min-w-0"
                        >
                          {item.photoUrl || item.pendingPhotoDataUrl ? (
                            <img
                              src={item.photoUrl ?? item.pendingPhotoDataUrl}
                              alt={item.title}
                              className="h-11 w-11 shrink-0 rounded-xl object-cover border border-white/10"
                            />
                          ) : (
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                                assignedHere
                                  ? 'bg-sun text-canvas'
                                  : 'border border-white/25'
                              }`}
                            >
                              {assignedHere && <Check className="h-3 w-3 stroke-[3]" />}
                            </span>
                          )}

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="text-sm font-semibold text-white truncate">
                                {item.title}
                              </p>
                              {assignedHere && (
                                <span className="rounded-full bg-sun-soft px-2 py-0.5 text-[10px] font-semibold text-sun">
                                  At {activeLocationInfo.shortLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-[11.5px] text-lavender truncate">
                              {getCategoryLabel(item.category)}
                              {assignment?.configNote || item.specs
                                ? ` · ${assignment?.configNote || item.specs}`
                                : ''}
                              {item.pendingPhotoDataUrl && isSignedIn
                                ? ' · Photo queued for upload'
                                : ''}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenEditCustom(item)}
                          aria-label={`Edit ${item.title}`}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lavender hover:bg-white/[0.06] hover:text-white transition"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onResetLocationDefaults(activeLocation);
                  }}
                  className="text-xs text-lavender hover:text-white transition"
                >
                  Reset {activeLocationInfo.label} defaults
                </button>
              </div>
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
