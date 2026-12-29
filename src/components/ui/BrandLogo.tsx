interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        width="24"
        height="20"
        viewBox="0 0 28 22"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="1" y="9" width="4" height="8" rx="2" fill="var(--color-accent-warm)" />
        <rect x="8" y="3" width="4" height="16" rx="2" fill="var(--color-accent-warm)" />
        <rect x="15" y="6" width="4" height="12" rx="2" fill="var(--color-accent-warm)" />
        <rect x="22" y="9" width="4" height="7" rx="2" fill="var(--color-accent-warm)" />
      </svg>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-tight text-white">
          Workout Wise
        </span>
      )}
    </div>
  );
}
