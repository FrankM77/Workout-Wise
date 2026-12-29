import { Shield, Target } from 'lucide-react';
import { Card } from '@/components/ui';
import { SettingsRow } from '@/components/ui/SettingsRow';
import { formatLimitationsSummary, getGoalLabel } from '@/data/metadata';
import type { GoalId, LimitationId } from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';

interface GoalsLimitationsCardProps {
  goal: GoalId;
  limitations: LimitationId[];
  onOpenGoalPicker: () => void;
  onOpenLimitationsPicker: () => void;
}

export function GoalsLimitationsCard({
  goal,
  limitations,
  onOpenGoalPicker,
  onOpenLimitationsPicker,
}: GoalsLimitationsCardProps) {
  return (
    <Card
      as="section"
      padding="none"
      aria-label="Goals and limitations"
      className="overflow-hidden rounded-card-compact"
    >
      <SettingsRow
        icon={<Target className="h-5 w-5" />}
        label="Goal"
        value={getGoalLabel(goal)}
        onClick={() => {
          triggerHaptic('light');
          onOpenGoalPicker();
        }}
      />
      <SettingsRow
        icon={<Shield className="h-5 w-5" />}
        label="Limitations"
        value={formatLimitationsSummary(limitations)}
        showDivider
        onClick={() => {
          triggerHaptic('light');
          onOpenLimitationsPicker();
        }}
      />
    </Card>
  );
}
