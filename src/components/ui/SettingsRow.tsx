import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

interface SettingsRowProps {
  icon: ReactNode;
  label: string;
  value: string;
  onClick: () => void;
  showDivider?: boolean;
}

export function SettingsRow({
  icon,
  label,
  value,
  onClick,
  showDivider = false,
}: SettingsRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center justify-between gap-3 px-4 py-3.5 min-h-[54px] text-left hover:bg-white/[0.03] active:bg-white/[0.06] transition ${
        showDivider ? 'border-t border-white/[0.07]' : ''
      }`}
    >
      <span className="flex items-center gap-3 min-w-0">
        <span className="text-lavender shrink-0" aria-hidden="true">
          {icon}
        </span>
        <span className="text-[15px] font-medium text-white truncate">{label}</span>
      </span>
      <span className="flex items-center gap-1.5 shrink-0">
        <span className="text-[14px] text-lavender-bright">{value}</span>
        <ChevronRight className="h-4 w-4 text-lavender/70" aria-hidden="true" />
      </span>
    </button>
  );
}
