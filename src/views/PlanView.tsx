import { useState } from 'react';
import {
  BarChart3,
  Building2,
  Calendar,
  Check,
  Clock,
  Cloud,
  CloudOff,
  Dumbbell,
  Home,
  Info,
  Layers,
  Loader2,
  LogIn,
  LogOut,
  Pencil,
  PersonStanding,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { CustomEquipmentModal } from '@/components/modals/CustomEquipmentModal';
import { LocationResistanceModal } from '@/components/modals/LocationResistanceModal';
import { ProgressionRulesModal } from '@/components/modals/ProgressionRulesModal';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { SettingsRow } from '@/components/ui/SettingsRow';
import {
  EQUIPMENT_CATEGORIES,
  getCategoryLabel,
  makeAssignmentId,
  STANDARD_EQUIPMENT_CATALOG,
} from '@/data/equipmentCatalog';
import {
  DURATION_OPTIONS,
  EXPERIENCE_OPTIONS,
  FORMAT_OPTIONS,
  formatLimitationsSummary,
  FREQUENCY_OPTIONS,
  getExperienceLabel,
  getFormatLabel,
  getGoalLabel,
  GOAL_OPTIONS,
  LIMITATION_OPTIONS,
  LOCATION_META,
  LOCATION_ORDER,
} from '@/data/metadata';
import type {
  CustomEquipmentItem,
  EquipmentCategoryId,
  LimitationId,
  LocationId,
  LocationInventoryAssignment,
} from '@/models/types';
import { useAuthStore } from '@/stores/authStore';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';
import { getSyncStatusDisplay } from '@/utils/syncStatusDisplay';

type PickerType =
  | null
  | 'goal'
  | 'limitations'
  | 'frequency'
  | 'duration'
  | 'experience'
  | 'format';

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

export function PlanView() {
  const plan = useWorkoutStore((s) => s.plan);
  const locationInventory = useWorkoutStore((s) => s.locationInventory);
  const customEquipment = useWorkoutStore((s) => s.customEquipment);
  const updatePlan = useWorkoutStore((s) => s.updatePlan);
  const setActiveLocation = useWorkoutStore((s) => s.setActiveLocation);
  const toggleLocationEquipment = useWorkoutStore((s) => s.toggleLocationEquipment);
  const assignEquipmentToLocation = useWorkoutStore((s) => s.assignEquipmentToLocation);
  const unassignEquipmentFromLocation = useWorkoutStore((s) => s.unassignEquipmentFromLocation);
  const updateAssignmentConfig = useWorkoutStore((s) => s.updateAssignmentConfig);
  const addCustomEquipment = useWorkoutStore((s) => s.addCustomEquipment);
  const removeCustomEquipment = useWorkoutStore((s) => s.removeCustomEquipment);
  const resetLocationEquipment = useWorkoutStore((s) => s.resetLocationEquipment);
  const resetDemoData = useWorkoutStore((s) => s.resetDemoData);

  const authUser = useAuthStore((s) => s.user);
  const isSigningIn = useAuthStore((s) => s.isSigningIn);
  const isOnline = useAuthStore((s) => s.isOnline);
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const syncError = useAuthStore((s) => s.syncError);
  const pendingWriteCount = useAuthStore((s) => s.pendingWriteCount);
  const firebaseAvailable = useAuthStore((s) => s.firebaseAvailable);
  const usingEmulators = useAuthStore((s) => s.usingEmulators);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const signOutUser = useAuthStore((s) => s.signOutUser);

  const syncDisplay = getSyncStatusDisplay({
    user: authUser,
    isOnline,
    syncStatus,
    pendingWriteCount,
    firebaseAvailable,
    usingEmulators,
  });

  const [activePicker, setActivePicker] = useState<PickerType>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingCustomItem, setEditingCustomItem] = useState<CustomEquipmentItem | null>(null);
  const [editingAssignment, setEditingAssignment] = useState<{
    assignment: LocationInventoryAssignment;
    label: string;
  } | null>(null);
  const [equipmentFilter, setEquipmentFilter] = useState<'assigned' | 'all' | EquipmentCategoryId>(
    'assigned',
  );
  const [equipmentSearch, setEquipmentSearch] = useState('');

  const activeLocationInfo = LOCATION_META[plan.activeLocation];
  const isNoEquipment = plan.activeLocation === 'no_equipment';
  const activeAssignments = isNoEquipment
    ? []
    : locationInventory.filter((a) => a.locationId === plan.activeLocation);
  const bodyweightSurfaces = plan.customEquipmentByLocation?.no_equipment ?? [];
  const surfaceSuggestions = ['Open Floor', 'Wall Support', 'Sturdy Chair / Step', 'Exercise Mat'];

  const filteredStandardCatalog = STANDARD_EQUIPMENT_CATALOG.filter((item) => {
    const query = equipmentSearch.trim().toLowerCase();
    if (query) {
      return (
        item.label.toLowerCase().includes(query) ||
        getCategoryLabel(item.category).toLowerCase().includes(query)
      );
    }
    if (equipmentFilter === 'all') return true;
    if (equipmentFilter === 'assigned') {
      if (isNoEquipment) return false;
      const assignmentId = makeAssignmentId(
        plan.activeLocation as Exclude<LocationId, 'no_equipment'>,
        'standard',
        item.id,
      );
      return activeAssignments.some((a) => a.id === assignmentId);
    }
    return item.category === equipmentFilter;
  });

  const handleToggleLimitation = (id: LimitationId) => {
    triggerHaptic('light');
    const exists = plan.limitations.includes(id);
    const next = exists
      ? plan.limitations.filter((item) => item !== id)
      : [...plan.limitations, id];
    updatePlan({ limitations: next });
  };

  const openAssignmentConfigEditor = (assignment: LocationInventoryAssignment, label: string) => {
    triggerHaptic('light');
    setEditingAssignment({ assignment, label });
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 pt-5 pb-14">
      <div className="mb-5">
        <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-white">Plan</h1>
        <p className="mt-1 text-[14px] text-lavender leading-relaxed">
          Set your preferences. Your workout is generated from this plan and adapts over time.
        </p>
      </div>

      <div className="space-y-6">
        {/* Optional Cloud Sync & Account Card */}
        <section
          aria-label="Account and cloud sync"
          className="rounded-[22px] bg-surface border border-white/[0.06] p-4 sm:p-5 shadow-card"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  syncDisplay.tone === 'synced'
                    ? 'bg-[#67c873]/15 text-[#67c873]'
                    : syncDisplay.tone === 'syncing'
                      ? 'bg-sun-soft text-sun'
                      : syncDisplay.tone === 'warning'
                        ? 'bg-surface-warm text-sun'
                        : syncDisplay.tone === 'error'
                          ? 'bg-coral-muted text-coral'
                          : 'bg-surface-elevated text-lavender'
                }`}
              >
                {syncDisplay.tone === 'synced' ? (
                  <Cloud className="h-5 w-5" aria-hidden="true" />
                ) : syncDisplay.tone === 'syncing' ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : syncDisplay.tone === 'error' || syncStatus === 'auth_paused' ? (
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <CloudOff className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-white truncate">
                  {syncDisplay.title}
                </p>
                <p className="text-xs text-lavender leading-snug">
                  {syncDisplay.subtitle}
                </p>
              </div>
            </div>

            {authUser ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  void signOutUser();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/10 bg-surface-subtle px-4 text-xs font-semibold text-lavender-bright hover:text-white transition"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn || !firebaseAvailable}
                onClick={() => {
                  triggerHaptic('light');
                  void signInWithGoogle();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-coral px-4 text-xs font-semibold text-white shadow-coral hover:bg-coral-hover disabled:opacity-45 transition"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isSigningIn ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>

          {syncError && (
            <p className="mt-2.5 text-xs text-sun leading-snug" role="status">
              {syncError}
            </p>
          )}
        </section>

        {/* Group 1: Goal & Injuries/Limitations */}
        <section
          aria-label="Goals and limitations"
          className="overflow-hidden rounded-[22px] bg-surface border border-white/[0.06] shadow-card"
        >
          <SettingsRow
            icon={<Target className="h-5 w-5" />}
            label="Goal"
            value={getGoalLabel(plan.goal)}
            onClick={() => {
              triggerHaptic('light');
              setActivePicker('goal');
            }}
          />
          <SettingsRow
            icon={<Shield className="h-5 w-5" />}
            label="Limitations"
            value={formatLimitationsSummary(plan.limitations)}
            showDivider
            onClick={() => {
              triggerHaptic('light');
              setActivePicker('limitations');
            }}
          />
        </section>

        {/* Group 2: Location & Per-Location Equipment Inventory */}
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
              const isSelected = plan.activeLocation === locId;
              return (
                <button
                  key={locId}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => {
                    triggerHaptic('light');
                    setActiveLocation(locId);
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
          <div className="rounded-[22px] bg-surface border border-white/[0.06] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div>
                <h3 className="text-[15px] font-semibold text-white">
                  Equipment at {activeLocationInfo.label}
                </h3>
                <p className="text-xs text-lavender mt-0.5">{activeLocationInfo.description}</p>
              </div>
              <span className="rounded-full bg-surface-subtle border border-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-sun shrink-0">
                {isNoEquipment ? 'Bodyweight constraint' : `${activeAssignments.length} assigned`}
              </span>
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
                    {surfaceSuggestions.map((surface) => {
                      const active = bodyweightSurfaces.includes(surface);
                      return (
                        <button
                          key={surface}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            if (active) removeCustomEquipment('no_equipment', surface);
                            else addCustomEquipment('no_equipment', surface);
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
                {/* Search & Category Filter Pills across 75 standard equipment items */}
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-lavender"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={equipmentSearch}
                      onChange={(e) => setEquipmentSearch(e.target.value)}
                      placeholder={`Search ${STANDARD_EQUIPMENT_CATALOG.length} standard equipment items...`}
                      aria-label="Search standard equipment catalog"
                      className="w-full min-h-[42px] rounded-xl border border-white/10 bg-surface-subtle pl-9 pr-3.5 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
                    />
                  </div>

                  {!equipmentSearch.trim() && (
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setEquipmentFilter('assigned')}
                        className={`shrink-0 min-h-[34px] rounded-full border px-3 text-xs font-medium transition ${
                          equipmentFilter === 'assigned'
                            ? 'border-coral bg-coral-muted text-white'
                            : 'border-white/[0.08] bg-surface-subtle text-lavender hover:text-white'
                        }`}
                      >
                        Assigned ({activeAssignments.filter((a) => a.equipmentType === 'standard').length})
                      </button>
                      {EQUIPMENT_CATEGORIES.filter((c) => c.id !== 'other').map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setEquipmentFilter(cat.id)}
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
                        onClick={() => setEquipmentFilter('all')}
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
                        plan.activeLocation as Exclude<LocationId, 'no_equipment'>,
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
                              toggleLocationEquipment(plan.activeLocation, item.id);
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
                              onClick={() => openAssignmentConfigEditor(assignment, item.label)}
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
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setEditingCustomItem(null);
                        setCustomModalOpen(true);
                      }}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-coral-muted border border-coral/35 px-3.5 text-xs font-semibold text-coral hover:bg-coral/25 transition"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Custom</span>
                    </button>
                  </div>

                  {customEquipment.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-white/10 bg-surface-subtle/60 px-3.5 py-3 text-xs text-lavender">
                      No custom equipment added yet. Add items like a trap bar, gymnastic rings, or
                      specialty bands with photos and per-location specs.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {customEquipment.map((item) => {
                        const loc = plan.activeLocation as Exclude<LocationId, 'no_equipment'>;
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
                                  unassignEquipmentFromLocation(loc, 'custom', item.id);
                                } else {
                                  assignEquipmentToLocation(loc, 'custom', item.id, item.specs);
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
                                  {item.pendingPhotoDataUrl && authUser
                                    ? ' · Photo queued for upload'
                                    : ''}
                                </p>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setEditingCustomItem(item);
                                setCustomModalOpen(true);
                              }}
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
                        resetLocationEquipment(plan.activeLocation);
                      }}
                      className="text-xs text-lavender hover:text-white transition"
                    >
                      Reset {activeLocationInfo.label} defaults
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Group 3: Training Frequency, Duration, Experience, Workout Format */}
        <section
          aria-label="Training preferences"
          className="overflow-hidden rounded-[22px] bg-surface border border-white/[0.06] shadow-card"
        >
          <SettingsRow
            icon={<Calendar className="h-5 w-5" />}
            label="Training Frequency"
            value={`${plan.trainingFrequency} days / week`}
            onClick={() => {
              triggerHaptic('light');
              setActivePicker('frequency');
            }}
          />
          <SettingsRow
            icon={<Clock className="h-5 w-5" />}
            label="Duration"
            value={`≈ ${plan.durationMinutes} min`}
            showDivider
            onClick={() => {
              triggerHaptic('light');
              setActivePicker('duration');
            }}
          />
          <SettingsRow
            icon={<BarChart3 className="h-5 w-5" />}
            label="Experience"
            value={getExperienceLabel(plan.experience)}
            showDivider
            onClick={() => {
              triggerHaptic('light');
              setActivePicker('experience');
            }}
          />
          <SettingsRow
            icon={<Layers className="h-5 w-5" />}
            label="Workout Format"
            value={getFormatLabel(plan.workoutFormat)}
            showDivider
            onClick={() => {
              triggerHaptic('light');
              setActivePicker('format');
            }}
          />
          <SettingsRow
            icon={<Sparkles className="h-5 w-5 text-sun" />}
            label="Progression Rules"
            value="Autoregulated"
            showDivider
            onClick={() => {
              triggerHaptic('light');
              setRulesModalOpen(true);
            }}
          />
        </section>

        {/* Subtle Reset Sample Data Footer (shown only in local guest mode) */}
        {!authUser && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                resetDemoData();
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs text-lavender hover:text-white transition"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset sample data</span>
            </button>
          </div>
        )}
      </div>

      {/* Picker Sheets */}
      <BottomSheet
        isOpen={activePicker === 'goal'}
        onClose={() => setActivePicker(null)}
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
                  updatePlan({ goal: opt.id });
                  setActivePicker(null);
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
        onClose={() => setActivePicker(null)}
        title="Injuries & Limitations"
        subtitle="Selected areas automatically filter out aggravating movements."
      >
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              updatePlan({ limitations: [] });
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
                onClick={() => handleToggleLimitation(opt.id)}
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
            onClick={() => setActivePicker(null)}
            className="mt-3 w-full min-h-[48px] rounded-full bg-coral py-3 text-sm font-semibold text-white"
          >
            Done
          </button>
        </div>
      </BottomSheet>

      <BottomSheet
        isOpen={activePicker === 'frequency'}
        onClose={() => setActivePicker(null)}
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
                  updatePlan({ trainingFrequency: days });
                  setActivePicker(null);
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
        onClose={() => setActivePicker(null)}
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
                  updatePlan({ durationMinutes: mins });
                  setActivePicker(null);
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
        onClose={() => setActivePicker(null)}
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
                  updatePlan({ experience: opt.id });
                  setActivePicker(null);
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
        onClose={() => setActivePicker(null)}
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
                  updatePlan({ workoutFormat: opt.id });
                  setActivePicker(null);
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

      {/* Per-location Variable Resistance & Equipment Configuration Sheet */}
      <LocationResistanceModal
        assignment={editingAssignment?.assignment ?? null}
        label={editingAssignment?.label ?? ''}
        onSave={(assignmentId, note, resistanceConfig) => {
          updateAssignmentConfig(assignmentId, note, resistanceConfig);
        }}
        onClose={() => setEditingAssignment(null)}
      />

      {/* Custom Equipment Create / Edit Modal */}
      <CustomEquipmentModal
        isOpen={customModalOpen}
        editingItem={editingCustomItem}
        defaultLocation={plan.activeLocation}
        onClose={() => {
          setCustomModalOpen(false);
          setEditingCustomItem(null);
        }}
      />

      <ProgressionRulesModal
        isOpen={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
      />
    </div>
  );
}
