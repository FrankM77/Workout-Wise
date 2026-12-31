import { useRef, useState, type ChangeEvent } from 'react';
import { AlertTriangle, Download, HardDrive, Upload } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { useWorkoutStore } from '@/stores/useWorkoutStore';
import {
  exportBackupPayload,
  getBackupFilename,
  parseAndValidateBackup,
  serializeBackupJson,
  type WorkoutWiseBackupV1,
} from '@/utils/backup';
import { triggerHaptic } from '@/utils/haptics';

interface DataBackupCardProps {
  isSignedIn: boolean;
}

function formatBackupTimestamp(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function DataBackupCard({ isSignedIn }: DataBackupCardProps) {
  const restoreBackup = useWorkoutStore((s) => s.restoreBackup);
  const showToast = useWorkoutStore((s) => s.showToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<WorkoutWiseBackupV1 | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleExport = () => {
    triggerHaptic('light');
    setErrorMessage(null);

    try {
      const state = useWorkoutStore.getState();
      const now = new Date();
      const payload = exportBackupPayload(
        {
          plan: state.plan,
          locationInventory: state.locationInventory,
          customEquipment: state.customEquipment,
          progressions: state.progressions,
          activeWorkout: state.activeWorkout,
          history: state.history,
          dailyReadinessByDate: state.dailyReadinessByDate,
          focusOverride: state.focusOverride,
        },
        now,
      );
      const json = serializeBackupJson(payload);
      const filename = getBackupFilename(now);

      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      showToast(`Exported ${filename}.`);
    } catch {
      setErrorMessage('Could not create the backup file on this browser.');
    }
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    try {
      const rawText = await file.text();
      const result = parseAndValidateBackup(rawText);
      if (!result.ok) {
        triggerHaptic('light');
        setErrorMessage(result.error);
        return;
      }
      triggerHaptic('light');
      setPendingBackup(result.payload);
    } catch {
      setErrorMessage('Unable to read the selected file.');
    }
  };

  const handleConfirmRestore = () => {
    if (!pendingBackup) return;
    triggerHaptic('success');
    restoreBackup(pendingBackup);
    setPendingBackup(null);
    setErrorMessage(null);
  };

  const activeSummary = pendingBackup?.data.activeWorkout
    ? `${pendingBackup.data.activeWorkout.title} · ${pendingBackup.data.activeWorkout.exercises.length} exercises`
    : 'None (a fresh session will be generated)';

  return (
    <>
      <Card
        as="section"
        aria-label="Backup and restore local data"
        className="rounded-card-compact"
      >
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-input bg-surface-elevated text-sun">
            <HardDrive className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-white">Local JSON Backup</h2>
            <p className="mt-0.5 text-xs text-lavender leading-snug">
              Save a portable copy of your plan, equipment, progressions, and workout history, or
              restore from an earlier export.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            onClick={handleExport}
            className="min-h-[42px]"
          >
            <Download className="h-4 w-4 text-sun" aria-hidden="true" />
            <span>Export JSON</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            onClick={() => {
              triggerHaptic('light');
              setErrorMessage(null);
              fileInputRef.current?.click();
            }}
            className="min-h-[42px]"
          >
            <Upload className="h-4 w-4 text-lavender-bright" aria-hidden="true" />
            <span>Restore JSON</span>
          </Button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={(e) => void handleFileSelected(e)}
          className="hidden"
          aria-label="Choose Workout Wise JSON backup file"
        />

        {isSignedIn && (
          <p className="mt-2.5 text-[11.5px] text-lavender leading-snug">
            Restoring a backup updates local state on this device only and will not overwrite your
            cloud sync data.
          </p>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-coral/35 bg-coral-muted px-3 py-2.5 text-xs text-white"
          >
            <span className="leading-snug">{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="shrink-0 text-lavender-bright hover:text-white underline"
            >
              Dismiss
            </button>
          </div>
        )}
      </Card>

      {/* Two-Step Restore Confirmation Sheet */}
      <BottomSheet
        isOpen={Boolean(pendingBackup)}
        onClose={() => setPendingBackup(null)}
        title="Confirm Backup Restore"
        subtitle="Review backup contents before replacing data on this device"
        maxWidthClass="sm:max-w-[460px]"
      >
        {pendingBackup && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-surface-subtle p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-lavender">Exported</span>
                <span className="font-medium text-white tabular-nums">
                  {formatBackupTimestamp(pendingBackup.exportedAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-lavender">Schema version</span>
                <span className="font-medium text-white tabular-nums">
                  v{pendingBackup.schemaVersion}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-lavender">Completed workouts</span>
                <span className="font-medium text-white tabular-nums">
                  {pendingBackup.data.completedWorkouts.length}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-lavender">Active workout</span>
                <span className="font-medium text-white text-right truncate max-w-[220px]">
                  {activeSummary}
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl border border-sun/25 bg-surface-warm/75 p-3.5 text-xs">
              <AlertTriangle className="h-4 w-4 shrink-0 text-sun mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-white">This replaces local data on this device.</p>
                <p className="text-lavender leading-relaxed">
                  Your 168-hour muscle recovery readiness will be recomputed immediately from the
                  restored workout history.
                  {isSignedIn
                    ? ' Cloud sync records in Firestore will not be overwritten.'
                    : ''}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={handleConfirmRestore}
              >
                Confirm Restore
              </Button>
              <Button
                variant="secondary"
                size="md"
                fullWidth
                onClick={() => {
                  triggerHaptic('light');
                  setPendingBackup(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </BottomSheet>
    </>
  );
}
