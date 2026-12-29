import type { ReactNode } from 'react';

export type PillTone = 'neutral' | 'accent' | 'fresh' | 'moderate' | 'fatigued';
export type PillSize = 'sm' | 'md';

export interface PillProps {
  tone?: PillTone;
  size?: PillSize;
  onClick?: () => void;
  className?: string;
  title?: string;
  'aria-label'?: string;
  children: ReactNode;
}

const TONE_CLASSES: Record<PillTone, string> = {
  neutral: 'border-white/10 bg-surface-elevated text-lavender-bright',
  accent: 'border-coral/35 bg-coral-muted text-coral',
  fresh: 'border-readiness-fresh/30 bg-readiness-fresh/15 text-readiness-fresh',
  moderate: 'border-readiness-moderate/30 bg-readiness-moderate/15 text-readiness-moderate',
  fatigued: 'border-readiness-fatigued/35 bg-readiness-fatigued/15 text-readiness-fatigued',
};

const INTERACTIVE_TONE_CLASSES: Record<PillTone, string> = {
  neutral: 'hover:border-white/25 hover:text-white',
  accent: 'hover:bg-coral/25',
  fresh: 'hover:border-readiness-fresh/55',
  moderate: 'hover:border-readiness-moderate/55',
  fatigued: 'hover:border-readiness-fatigued/55',
};

const SIZE_CLASSES: Record<PillSize, string> = {
  sm: 'px-2.5 py-0.5 text-[11px] font-medium gap-1',
  md: 'min-h-[38px] px-3 py-1.5 text-[12.5px] font-medium gap-1.5',
};

export function Pill({
  tone = 'neutral',
  size = 'md',
  onClick,
  className = '',
  title,
  'aria-label': ariaLabel,
  children,
}: PillProps) {
  const baseClasses = [
    'inline-flex shrink-0 items-center rounded-pill border transition',
    TONE_CLASSES[tone],
    SIZE_CLASSES[size],
    onClick ? `${INTERACTIVE_TONE_CLASSES[tone]} active:scale-95` : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={ariaLabel}
        className={baseClasses}
      >
        {children}
      </button>
    );
  }

  return (
    <span title={title} aria-label={ariaLabel} className={baseClasses}>
      {children}
    </span>
  );
}
