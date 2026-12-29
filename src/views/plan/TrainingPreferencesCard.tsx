import { BarChart3, Calendar, Clock, Layers, RotateCcw, Sparkles } from 'lucide-react';
import { Button, Card } from '@/components/ui';
import { SettingsRow } from '@/components/ui/SettingsRow';
import { getExperienceLabel, getFormatLabel } from '@/data/metadata';
import type { ExperienceLevel, WorkoutFormat } from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';
import type { PlanPickerType } from '@/views/plan/usePlanViewState';

interface TrainingPreferencesCardProps {
  trainingFrequency: number;
  durationMinutes: number;
  experience: ExperienceLevel;
  workoutFormat: WorkoutFormat;
  showResetDemo: boolean;
  onOpenPicker: (picker: Exclude<PlanPickerType, null>) => void;
  onOpenProgressionRules: () => void;
  onResetDemoData: () => void;
}

export function TrainingPreferencesCard({
  trainingFrequency,
  durationMinutes,
  experience,
  workoutFormat,
  showResetDemo,
  onOpenPicker,
  onOpenProgressionRules,
  onResetDemoData,
}: TrainingPreferencesCardProps) {
  return (
    <>
      <Card
        as="section"
        padding="none"
        aria-label="Training preferences"
        className="overflow-hidden rounded-card-compact"
      >
        <SettingsRow
          icon={<Calendar className="h-5 w-5" />}
          label="Training Frequency"
          value={`${trainingFrequency} days / week`}
          onClick={() => {
            triggerHaptic('light');
            onOpenPicker('frequency');
          }}
        />
        <SettingsRow
          icon={<Clock className="h-5 w-5" />}
          label="Duration"
          value={`≈ ${durationMinutes} min`}
          showDivider
          onClick={() => {
            triggerHaptic('light');
            onOpenPicker('duration');
          }}
        />
        <SettingsRow
          icon={<BarChart3 className="h-5 w-5" />}
          label="Experience"
          value={getExperienceLabel(experience)}
          showDivider
          onClick={() => {
            triggerHaptic('light');
            onOpenPicker('experience');
          }}
        />
        <SettingsRow
          icon={<Layers className="h-5 w-5" />}
          label="Workout Format"
          value={getFormatLabel(workoutFormat)}
          showDivider
          onClick={() => {
            triggerHaptic('light');
            onOpenPicker('format');
          }}
        />
        <SettingsRow
          icon={<Sparkles className="h-5 w-5 text-sun" />}
          label="Progression Rules"
          value="Autoregulated"
          showDivider
          onClick={() => {
            triggerHaptic('light');
            onOpenProgressionRules();
          }}
        />
      </Card>

      {/* Subtle Reset Sample Data Footer (shown only in local guest mode) */}
      {showResetDemo && (
        <div className="flex justify-end pt-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              triggerHaptic('light');
              onResetDemoData();
            }}
            className="min-h-0 px-3 py-2 font-normal"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset sample data</span>
          </Button>
        </div>
      )}
    </>
  );
}
