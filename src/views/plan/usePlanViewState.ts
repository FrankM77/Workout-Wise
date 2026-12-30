import { useMemo, useState } from 'react';
import {
  getCategoryLabel,
  makeAssignmentId,
  STANDARD_EQUIPMENT_CATALOG,
} from '@/data/equipmentCatalog';
import { LOCATION_META } from '@/data/metadata';
import type {
  CustomEquipmentItem,
  EquipmentCategoryId,
  LimitationId,
  LocationId,
  LocationInventoryAssignment,
  WorkoutExercise,
} from '@/models/types';
import { useAuthStore } from '@/stores/authStore';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import { triggerHaptic } from '@/utils/haptics';
import { getSyncStatusDisplay } from '@/utils/syncStatusDisplay';

export type PlanPickerType =
  | null
  | 'goal'
  | 'limitations'
  | 'frequency'
  | 'duration'
  | 'experience'
  | 'format';

export const BODYWEIGHT_SURFACE_SUGGESTIONS = [
  'Open Floor',
  'Wall Support',
  'Sturdy Chair / Step',
  'Exercise Mat',
] as const;

export function usePlanViewState() {
  const plan = useWorkoutStore((s) => s.plan);
  const activeWorkout = useWorkoutStore((s) => s.activeWorkout);
  const locationInventory = useWorkoutStore((s) => s.locationInventory);
  const customEquipment = useWorkoutStore((s) => s.customEquipment);
  const updatePlan = useWorkoutStore((s) => s.updatePlan);
  const replacePlanExercise = useWorkoutStore((s) => s.replacePlanExercise);
  const clearPlanExerciseOverrides = useWorkoutStore((s) => s.clearPlanExerciseOverrides);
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

  const [activePicker, setActivePicker] = useState<PlanPickerType>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingCustomItem, setEditingCustomItem] = useState<CustomEquipmentItem | null>(null);
  const [editingAssignment, setEditingAssignment] = useState<{
    assignment: LocationInventoryAssignment;
    label: string;
  } | null>(null);
  const [replacingSlot, setReplacingSlot] = useState<{
    slotIndex: number;
    exercise: WorkoutExercise;
  } | null>(null);
  const [equipmentFilter, setEquipmentFilter] = useState<'assigned' | 'all' | EquipmentCategoryId>(
    'assigned',
  );
  const [equipmentSearch, setEquipmentSearch] = useState('');

  const syncDisplay = useMemo(
    () =>
      getSyncStatusDisplay({
        user: authUser,
        isOnline,
        syncStatus,
        pendingWriteCount,
        firebaseAvailable,
        usingEmulators,
      }),
    [authUser, isOnline, syncStatus, pendingWriteCount, firebaseAvailable, usingEmulators],
  );

  const activeLocationInfo = LOCATION_META[plan.activeLocation];
  const isNoEquipment = plan.activeLocation === 'no_equipment';
  const activeAssignments = useMemo(
    () =>
      isNoEquipment
        ? []
        : locationInventory.filter((a) => a.locationId === plan.activeLocation),
    [isNoEquipment, locationInventory, plan.activeLocation],
  );
  const bodyweightSurfaces = plan.customEquipmentByLocation?.no_equipment ?? [];

  const filteredStandardCatalog = useMemo(
    () =>
      STANDARD_EQUIPMENT_CATALOG.filter((item) => {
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
      }),
    [activeAssignments, equipmentFilter, equipmentSearch, isNoEquipment, plan.activeLocation],
  );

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

  const openAddCustomModal = () => {
    triggerHaptic('light');
    setEditingCustomItem(null);
    setCustomModalOpen(true);
  };

  const openEditCustomModal = (item: CustomEquipmentItem) => {
    triggerHaptic('light');
    setEditingCustomItem(item);
    setCustomModalOpen(true);
  };

  const closeCustomModal = () => {
    setCustomModalOpen(false);
    setEditingCustomItem(null);
  };

  const openReplaceSlot = (slotIndex: number, exercise: WorkoutExercise) => {
    setReplacingSlot({ slotIndex, exercise });
  };

  const handleSelectPlanReplacement = (newExerciseId: string) => {
    if (!replacingSlot) return;
    const result = replacePlanExercise(replacingSlot.slotIndex, newExerciseId);
    if (result.replaced) {
      setReplacingSlot(null);
    }
  };

  return {
    plan,
    activeWorkout,
    customEquipment,
    authUser,
    isSigningIn,
    syncStatus,
    syncError,
    firebaseAvailable,
    syncDisplay,
    activeLocationInfo,
    isNoEquipment,
    activeAssignments,
    bodyweightSurfaces,
    filteredStandardCatalog,
    activePicker,
    setActivePicker,
    rulesModalOpen,
    setRulesModalOpen,
    customModalOpen,
    editingCustomItem,
    editingAssignment,
    setEditingAssignment,
    replacingSlot,
    setReplacingSlot,
    openReplaceSlot,
    handleSelectPlanReplacement,
    clearPlanExerciseOverrides,
    equipmentFilter,
    setEquipmentFilter,
    equipmentSearch,
    setEquipmentSearch,
    signInWithGoogle,
    signOutUser,
    updatePlan,
    setActiveLocation,
    toggleLocationEquipment,
    assignEquipmentToLocation,
    unassignEquipmentFromLocation,
    updateAssignmentConfig,
    addCustomEquipment,
    removeCustomEquipment,
    resetLocationEquipment,
    resetDemoData,
    handleToggleLimitation,
    openAssignmentConfigEditor,
    openAddCustomModal,
    openEditCustomModal,
    closeCustomModal,
  };
}
