import { getReadinessColor } from '@/engine/recoveryEngine';
import type { ReadinessTier } from '@/models/types';

interface StatusIndicatorProps {
  pct: number;
  label: string;
  tier?: ReadinessTier;
  compact?: boolean;
}

export function StatusIndicator({ pct, label, compact = false }: StatusIndicatorProps) {
  const color = getReadinessColor(pct);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-surface-subtle ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } font-medium text-white`}
    >
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <span>{label}</span>
      <span className="text-lavender">{pct}%</span>
    </span>
  );
}
