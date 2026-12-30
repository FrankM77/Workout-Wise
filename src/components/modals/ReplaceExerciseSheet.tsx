import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Search, Sparkles, X } from 'lucide-react';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { ExerciseThumbnail } from '@/components/ui/ExerciseThumbnail';
import {
  getLocationMaxWeightForCapability,
  resolveEffectiveEquipmentForLocation,
} from '@/data/equipmentCatalog';
import { EXERCISE_MAP, EXERCISES } from '@/data/exercises';
import { EQUIPMENT_LABELS, LOCATION_META, MUSCLE_META } from '@/data/metadata';
import {
  isExerciseAllowedForEquipment,
  isExerciseSafeForLimitations,
} from '@/engine/workoutGenerator';
import type { ExerciseDefinition, LocationId, WorkoutExercise } from '@/models/types';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';

interface ReplaceExerciseSheetProps {
  isOpen: boolean;
  currentExercise: WorkoutExercise;
  activeExerciseIds: string[];
  locationId?: LocationId;
  subtitle?: string;
  onSelect: (newExerciseId: string) => void;
  onClose: () => void;
}

function formatEquipmentSummary(ex: ExerciseDefinition): string {
  const req = ex.requiredEquipment;
  if (req.length === 0 || (req.length === 1 && req[0] === 'bodyweight')) {
    return 'Bodyweight';
  }
  return req.map((id) => EQUIPMENT_LABELS[id]).join(' · ');
}

export function ReplaceExerciseSheet({
  isOpen,
  currentExercise,
  activeExerciseIds,
  locationId,
  subtitle,
  onSelect,
  onClose,
}: ReplaceExerciseSheetProps) {
  const plan = useWorkoutStore((s) => s.plan);
  const workoutLocationId = useWorkoutStore((s) => s.activeWorkout.locationId);
  const activeLocationId = locationId ?? workoutLocationId;
  const locationInventory = useWorkoutStore((s) => s.locationInventory);
  const customEquipment = useWorkoutStore((s) => s.customEquipment);
  const progressions = useWorkoutStore((s) => s.progressions);

  const [searchQuery, setSearchQuery] = useState('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setShowAll(false);
  }, [isOpen]);

  const currentDef = EXERCISE_MAP[currentExercise.exerciseId];
  const primaryMuscles = useMemo(() => currentDef?.primaryMuscles ?? [], [currentDef]);
  const primaryMuscleSummary = primaryMuscles
    .map((m) => MUSCLE_META[m]?.label ?? m)
    .join(', ');

  const isNoEquipment = activeLocationId === 'no_equipment';
  const locationLabel = LOCATION_META[activeLocationId].label;

  const availableEquipment = useMemo(
    () =>
      resolveEffectiveEquipmentForLocation(
        activeLocationId,
        locationInventory,
        customEquipment,
        plan.locationEquipment,
      ),
    [activeLocationId, locationInventory, customEquipment, plan.locationEquipment],
  );

  const inWorkoutIdSet = useMemo(() => {
    const ids = new Set(activeExerciseIds);
    ids.delete(currentExercise.exerciseId);
    return ids;
  }, [activeExerciseIds, currentExercise.exerciseId]);

  const candidates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const filtered = EXERCISES.filter((ex) => {
      if (ex.id === currentExercise.exerciseId) return false;

      const matchesLocation = isExerciseAllowedForEquipment(
        ex,
        availableEquipment,
        isNoEquipment,
      );
      const matchesMuscle =
        primaryMuscles.length === 0 ||
        ex.primaryMuscles.some((m) => primaryMuscles.includes(m));

      if (!showAll) {
        if (!matchesLocation || !matchesMuscle) return false;
      }

      if (!query) return true;

      const muscleText = [...ex.primaryMuscles, ...ex.secondaryMuscles]
        .map((m) => MUSCLE_META[m]?.label.toLowerCase() ?? m)
        .join(' ');
      const equipText = ex.requiredEquipment
        .map((eq) => EQUIPMENT_LABELS[eq]?.toLowerCase() ?? eq)
        .join(' ');

      return (
        ex.name.toLowerCase().includes(query) ||
        muscleText.includes(query) ||
        equipText.includes(query)
      );
    });

    return filtered
      .map((ex) => {
        const matchesLocation = isExerciseAllowedForEquipment(
          ex,
          availableEquipment,
          isNoEquipment,
        );
        const alreadyInWorkout = inWorkoutIdSet.has(ex.id);
        const matchesPrimaryLead =
          primaryMuscles.length > 0 && ex.primaryMuscles[0] === primaryMuscles[0];
        const matchesMuscle =
          primaryMuscles.length > 0 &&
          ex.primaryMuscles.some((m) => primaryMuscles.includes(m));
        const matchesPattern = Boolean(currentDef && ex.pattern === currentDef.pattern);
        const safeForLimitations = isExerciseSafeForLimitations(ex, plan.limitations);

        // Compute effective location cap preview for weighted exercises
        let locationCapLb: number | null = null;
        if (ex.trackingType === 'weight_reps' && !isNoEquipment) {
          for (const eq of ex.requiredEquipment) {
            if (eq === 'bodyweight') continue;
            const maxAtLoc = getLocationMaxWeightForCapability(
              activeLocationId,
              eq,
              locationInventory,
            );
            if (maxAtLoc !== null) {
              locationCapLb = locationCapLb === null ? maxAtLoc : Math.min(locationCapLb, maxAtLoc);
            }
          }
        }

        const rank =
          (alreadyInWorkout ? -60 : 0) +
          (matchesLocation ? 100 : 0) +
          (safeForLimitations ? 40 : 0) +
          (matchesPrimaryLead ? 24 : matchesMuscle ? 16 : 0) +
          (matchesPattern ? 8 : 0);

        return {
          ex,
          matchesLocation,
          alreadyInWorkout,
          safeForLimitations,
          locationCapLb,
          rank,
        };
      })
      .sort((a, b) => {
        if (b.rank !== a.rank) return b.rank - a.rank;
        return a.ex.name.localeCompare(b.ex.name);
      });
  }, [
    currentExercise.exerciseId,
    inWorkoutIdSet,
    availableEquipment,
    isNoEquipment,
    primaryMuscles,
    showAll,
    searchQuery,
    currentDef,
    plan.limitations,
    activeLocationId,
    locationInventory,
  ]);

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Replace Exercise"
      subtitle={
        subtitle ?? `Swapping ${currentExercise.name} · keeps ${currentExercise.sets.length} sets`
      }
      maxWidthClass="sm:max-w-[480px]"
    >
      <div className="space-y-3.5">
        {/* Search Input */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-lavender"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search exercise, muscle, or equipment..."
            aria-label="Search replacement exercises"
            className="w-full min-h-[44px] rounded-2xl border border-white/[0.08] bg-surface-subtle pl-10 pr-10 text-sm text-white placeholder:text-lavender-dim focus:border-coral focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-lavender hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Scope Toggle: Matched (Same Muscle + Current Location) vs Show All */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-full border border-white/[0.07] bg-surface-subtle p-0.5">
            <button
              type="button"
              aria-pressed={!showAll}
              onClick={() => {
                triggerHaptic('light');
                setShowAll(false);
              }}
              className={`min-h-[34px] rounded-full px-3 text-xs font-medium transition ${
                !showAll
                  ? 'bg-coral text-white shadow-sm'
                  : 'text-lavender hover:text-white'
              }`}
            >
              {primaryMuscleSummary ? `Same Muscle` : 'Suggested'}
            </button>
            <button
              type="button"
              aria-pressed={showAll}
              onClick={() => {
                triggerHaptic('light');
                setShowAll(true);
              }}
              className={`min-h-[34px] rounded-full px-3 text-xs font-medium transition ${
                showAll
                  ? 'bg-coral text-white shadow-sm'
                  : 'text-lavender hover:text-white'
              }`}
            >
              All Exercises
            </button>
          </div>

          <span className="text-[11.5px] text-lavender truncate">
            {!showAll
              ? `${primaryMuscleSummary || 'Matched'} · ${locationLabel}`
              : `${candidates.length} available`}
          </span>
        </div>

        {/* Candidate List */}
        {candidates.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.07] bg-surface-subtle px-4 py-7 text-center space-y-3">
            <p className="text-sm font-medium text-white">
              {searchQuery
                ? `No matches for "${searchQuery}"`
                : `No other ${primaryMuscleSummary || 'matching'} exercises available at ${locationLabel}`}
            </p>
            <p className="text-xs text-lavender">
              {showAll
                ? 'Try a different search term.'
                : 'Show all exercises to pick from the full library.'}
            </p>
            <div className="flex items-center justify-center gap-2">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="min-h-[38px] rounded-full border border-white/10 bg-surface px-4 text-xs font-medium text-white hover:border-white/25 transition"
                >
                  Clear search
                </button>
              )}
              {!showAll && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setShowAll(true);
                  }}
                  className="min-h-[38px] rounded-full bg-coral px-4 text-xs font-semibold text-white hover:bg-coral-hover transition"
                >
                  Show All Exercises
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {candidates.map(
              ({ ex, matchesLocation, alreadyInWorkout, safeForLimitations, locationCapLb }) => {
                const prev = progressions[ex.id];
                const musclesLabel = ex.primaryMuscles
                  .map((m) => MUSCLE_META[m]?.label ?? m)
                  .join(' · ');
                const effectivePrevWeight =
                  prev && ex.trackingType === 'weight_reps'
                    ? locationCapLb !== null
                      ? Math.min(prev.recommendedWeightLb, locationCapLb)
                      : prev.recommendedWeightLb
                    : null;
                const savedTargetLabel = prev
                  ? ex.trackingType === 'weight_reps'
                    ? `${prev.recommendedReps} × ${effectivePrevWeight} lb${
                        locationCapLb !== null && prev.recommendedWeightLb > locationCapLb
                          ? ' (capped)'
                          : ''
                      }`
                    : ex.trackingType === 'timed'
                      ? `${prev.recommendedReps} s`
                      : `${prev.recommendedReps} reps`
                  : null;

                return (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic('medium');
                      onSelect(ex.id);
                    }}
                    className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${
                      alreadyInWorkout
                        ? 'border-white/[0.05] bg-surface-subtle/60 opacity-80 hover:opacity-100 hover:border-coral/40'
                        : 'border-white/[0.07] bg-surface-subtle hover:border-coral/45 hover:bg-surface-elevated'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ExerciseThumbnail visual={ex.visual} size="sm" />
                      <div className="min-w-0">
                        <p className="text-[14.5px] font-semibold text-white truncate">{ex.name}</p>
                        <p className="mt-0.5 text-xs text-lavender truncate">
                          {musclesLabel} · {formatEquipmentSummary(ex)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          {savedTargetLabel && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sun-soft px-2 py-0.5 font-medium text-sun tabular-nums">
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              <span>Target {savedTargetLabel}</span>
                            </span>
                          )}
                          {alreadyInWorkout && (
                            <span className="rounded-full bg-surface px-2 py-0.5 text-lavender-bright border border-white/10">
                              Already in workout
                            </span>
                          )}
                          {!matchesLocation && (
                            <span className="rounded-full bg-surface px-2 py-0.5 text-lavender border border-white/[0.08]">
                              Not at {locationLabel}
                            </span>
                          )}
                          {!safeForLimitations && (
                            <span className="rounded-full bg-coral-muted px-2 py-0.5 text-coral">
                              Check limitation
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-surface text-lavender-bright"
                      aria-hidden="true"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </span>
                  </button>
                );
              },
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
