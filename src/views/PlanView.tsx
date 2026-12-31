import { CustomEquipmentModal } from '@/components/modals/CustomEquipmentModal';
import { LocationResistanceModal } from '@/components/modals/LocationResistanceModal';
import { ProgressionRulesModal } from '@/components/modals/ProgressionRulesModal';
import { ReplaceExerciseSheet } from '@/components/modals/ReplaceExerciseSheet';
import { AccountSyncCard } from '@/views/plan/AccountSyncCard';
import { DataBackupCard } from '@/views/plan/DataBackupCard';
import { EquipmentInventoryCard } from '@/views/plan/EquipmentInventoryCard';
import { GoalsLimitationsCard } from '@/views/plan/GoalsLimitationsCard';
import { PlanLineupCard } from '@/views/plan/PlanLineupCard';
import { PlanPickerSheets } from '@/views/plan/PlanPickerSheets';
import { TrainingPreferencesCard } from '@/views/plan/TrainingPreferencesCard';
import { usePlanViewState } from '@/views/plan/usePlanViewState';

export function PlanView() {
  const state = usePlanViewState();

  return (
    <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 pt-5 pb-14">
      <div className="mb-5">
        <h1 className="text-[26px] sm:text-[28px] font-bold tracking-tight text-white">Plan</h1>
        <p className="mt-1 text-[14px] text-lavender leading-relaxed">
          Set your preferences. Your workout is generated from this plan and adapts over time.
        </p>
      </div>

      <div className="space-y-6">
        <AccountSyncCard
          authUser={state.authUser}
          isSigningIn={state.isSigningIn}
          firebaseAvailable={state.firebaseAvailable}
          syncStatus={state.syncStatus}
          syncError={state.syncError}
          syncDisplay={state.syncDisplay}
          onSignIn={state.signInWithGoogle}
          onSignOut={state.signOutUser}
        />

        <GoalsLimitationsCard
          goal={state.plan.goal}
          limitations={state.plan.limitations}
          onOpenGoalPicker={() => state.setActivePicker('goal')}
          onOpenLimitationsPicker={() => state.setActivePicker('limitations')}
        />

        <PlanLineupCard
          activeWorkout={state.activeWorkout}
          focusOverrides={state.plan.exerciseSlotOverrides?.[state.activeWorkout.title]}
          onOpenReplaceSlot={state.openReplaceSlot}
          onClearOverrides={state.clearPlanExerciseOverrides}
        />

        <EquipmentInventoryCard
          activeLocation={state.plan.activeLocation}
          activeLocationInfo={state.activeLocationInfo}
          isNoEquipment={state.isNoEquipment}
          isSignedIn={Boolean(state.authUser)}
          activeAssignments={state.activeAssignments}
          bodyweightSurfaces={state.bodyweightSurfaces}
          filteredStandardCatalog={state.filteredStandardCatalog}
          customEquipment={state.customEquipment}
          equipmentFilter={state.equipmentFilter}
          equipmentSearch={state.equipmentSearch}
          onSelectLocation={state.setActiveLocation}
          onChangeFilter={state.setEquipmentFilter}
          onChangeSearch={state.setEquipmentSearch}
          onToggleStandardEquipment={state.toggleLocationEquipment}
          onEditAssignmentConfig={state.openAssignmentConfigEditor}
          onAssignCustomToLocation={(loc, id, specs) =>
            state.assignEquipmentToLocation(loc, 'custom', id, specs)
          }
          onUnassignCustomFromLocation={(loc, id) =>
            state.unassignEquipmentFromLocation(loc, 'custom', id)
          }
          onAddSurface={(surface) => state.addCustomEquipment('no_equipment', surface)}
          onRemoveSurface={(surface) => state.removeCustomEquipment('no_equipment', surface)}
          onOpenAddCustom={state.openAddCustomModal}
          onOpenEditCustom={state.openEditCustomModal}
          onResetLocationDefaults={state.resetLocationEquipment}
        />

        <TrainingPreferencesCard
          trainingFrequency={state.plan.trainingFrequency}
          durationMinutes={state.plan.durationMinutes}
          experience={state.plan.experience}
          workoutFormat={state.plan.workoutFormat}
          showResetDemo={!state.authUser}
          onOpenPicker={(picker) => state.setActivePicker(picker)}
          onOpenProgressionRules={() => state.setRulesModalOpen(true)}
          onResetDemoData={state.resetDemoData}
        />

        <DataBackupCard isSignedIn={Boolean(state.authUser)} />
      </div>

      <PlanPickerSheets
        activePicker={state.activePicker}
        plan={state.plan}
        onUpdatePlan={state.updatePlan}
        onToggleLimitation={state.handleToggleLimitation}
        onClose={() => state.setActivePicker(null)}
      />

      <LocationResistanceModal
        assignment={state.editingAssignment?.assignment ?? null}
        label={state.editingAssignment?.label ?? ''}
        onSave={(assignmentId, note, resistanceConfig) => {
          state.updateAssignmentConfig(assignmentId, note, resistanceConfig);
        }}
        onClose={() => state.setEditingAssignment(null)}
      />

      <CustomEquipmentModal
        isOpen={state.customModalOpen}
        editingItem={state.editingCustomItem}
        defaultLocation={state.plan.activeLocation}
        onClose={state.closeCustomModal}
      />

      <ProgressionRulesModal
        isOpen={state.rulesModalOpen}
        onClose={() => state.setRulesModalOpen(false)}
      />

      {state.replacingSlot && (
        <ReplaceExerciseSheet
          isOpen
          currentExercise={state.replacingSlot.exercise}
          activeExerciseIds={state.activeWorkout.exercises.map((e) => e.exerciseId)}
          locationId={state.activeWorkout.locationId}
          subtitle={`Updates your ${state.activeWorkout.title} plan slot & future sessions`}
          onSelect={state.handleSelectPlanReplacement}
          onClose={() => state.setReplacingSlot(null)}
        />
      )}
    </div>
  );
}
