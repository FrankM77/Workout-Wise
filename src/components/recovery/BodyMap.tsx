import type { KeyboardEvent } from 'react';
import {
  BACK_SILHOUETTE_OUTLINE,
  BACK_VIEWBOX,
  BODY_BACK_PARTS,
  BODY_FRONT_PARTS,
  FRONT_SILHOUETTE_OUTLINE,
  FRONT_VIEWBOX,
  type AnatomicalPart,
} from '@/data/bodyMapPaths';
import { getReadinessColor } from '@/engine/recoveryEngine';
import type { MuscleGroupId, MuscleReadinessItem } from '@/models/types';

interface BodyMapProps {
  muscles: Record<MuscleGroupId, MuscleReadinessItem>;
  selectedMuscle: MuscleGroupId | null;
  onSelectMuscle: (id: MuscleGroupId) => void;
}

const FRONT_SLUG_TO_MUSCLE: Partial<Record<string, MuscleGroupId>> = {
  chest: 'chest',
  deltoids: 'front_delts',
  trapezius: 'upper_back',
  biceps: 'biceps',
  triceps: 'triceps',
  forearm: 'forearms',
  abs: 'core',
  obliques: 'core',
  quadriceps: 'quads',
  adductors: 'quads',
  calves: 'calves',
  tibialis: 'calves',
};

const BACK_SLUG_TO_MUSCLE: Partial<Record<string, MuscleGroupId>> = {
  trapezius: 'upper_back',
  'upper-back': 'lats',
  deltoids: 'rear_delts',
  triceps: 'triceps',
  forearm: 'forearms',
  'lower-back': 'lower_back',
  gluteal: 'glutes',
  hamstring: 'hamstrings',
  adductors: 'hamstrings',
  calves: 'calves',
};

const ALL_MUSCLE_IDS: MuscleGroupId[] = [
  'chest',
  'front_delts',
  'rear_delts',
  'upper_back',
  'lats',
  'biceps',
  'triceps',
  'forearms',
  'core',
  'lower_back',
  'glutes',
  'quads',
  'hamstrings',
  'calves',
];

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 255) + Math.round(255 * amount)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 255) + Math.round(255 * amount)));
  const b = Math.min(255, Math.max(0, (num & 255) + Math.round(255 * amount)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

interface SingleFigureProps {
  side: 'front' | 'back';
  viewBox: string;
  outlinePath: string;
  parts: AnatomicalPart[];
  slugMap: Partial<Record<string, MuscleGroupId>>;
  muscles: Record<MuscleGroupId, MuscleReadinessItem>;
  selectedMuscle: MuscleGroupId | null;
  onSelectMuscle: (id: MuscleGroupId) => void;
}

function AnatomicalFigure({
  side,
  viewBox,
  outlinePath,
  parts,
  slugMap,
  muscles,
  selectedMuscle,
  onSelectMuscle,
}: SingleFigureProps) {
  const prefix = `ww-${side}`;

  return (
    <figure className="flex flex-col items-center w-full max-w-[196px]">
      <svg
        viewBox={viewBox}
        className="w-full h-auto"
        role="img"
        aria-label={`${side === 'front' ? 'Front' : 'Back'} anatomical muscle readiness map`}
      >
        <defs>
          {/* Lighter muted slate underlay keeps internal crevices low-contrast rather than dark */}
          <linearGradient id={`${prefix}-underlay`} x1="20%" y1="0%" x2="80%" y2="100%">
            <stop offset="0%" stopColor="var(--color-bodymap-underlay-start)" />
            <stop offset="100%" stopColor="var(--color-bodymap-underlay-end)" />
          </linearGradient>

          {/* Calm matte slate shading for neutral structural regions (head, neck, knees, hands, feet) */}
          <linearGradient id={`${prefix}-neutral`} x1="20%" y1="0%" x2="80%" y2="100%">
            <stop offset="0%" stopColor="var(--color-bodymap-neutral-start)" />
            <stop offset="55%" stopColor="var(--color-bodymap-neutral-mid)" />
            <stop offset="100%" stopColor="var(--color-bodymap-neutral-end)" />
          </linearGradient>

          {/* Soft, matte per-muscle contour shading (toned-down contrast, no glossy highlight) */}
          {ALL_MUSCLE_IDS.map((id) => {
            const base = getReadinessColor(muscles[id]?.readinessPct ?? 85);
            return (
              <linearGradient
                key={`${prefix}-${id}`}
                id={`${prefix}-muscle-${id}`}
                x1="15%"
                y1="0%"
                x2="85%"
                y2="100%"
              >
                <stop offset="0%" stopColor={shadeHex(base, 0.05)} />
                <stop offset="55%" stopColor={base} />
                <stop offset="100%" stopColor={shadeHex(base, -0.06)} />
              </linearGradient>
            );
          })}

          {/* Gently lifted matte fill for the currently selected muscle group */}
          {ALL_MUSCLE_IDS.map((id) => {
            const base = getReadinessColor(muscles[id]?.readinessPct ?? 85);
            return (
              <linearGradient
                key={`${prefix}-sel-${id}`}
                id={`${prefix}-muscle-sel-${id}`}
                x1="15%"
                y1="0%"
                x2="85%"
                y2="100%"
              >
                <stop offset="0%" stopColor={shadeHex(base, 0.13)} />
                <stop offset="55%" stopColor={shadeHex(base, 0.06)} />
                <stop offset="100%" stopColor={shadeHex(base, -0.01)} />
              </linearGradient>
            );
          })}
        </defs>

        {/* Soft muted-slate silhouette backing so internal crevices read as muted slate, not pitch black */}
        {outlinePath && (
          <path
            d={`${outlinePath} Z`}
            fill={`url(#${prefix}-underlay)`}
            stroke="none"
            pointerEvents="none"
          />
        )}

        {/* Crisp individual anatomical muscle shapes with restrained muted-slate dividing linework */}
        {parts.map((part) => {
          const muscleId = slugMap[part.slug];

          // Neutral structural anatomy (head, hair, neck, knees, hands, ankles, feet)
          if (!muscleId) {
            return (
              <g key={part.slug} pointerEvents="none">
                {part.paths.map((d, idx) => (
                  <path
                    key={`${part.slug}-${idx}`}
                    d={d}
                    fill={`url(#${prefix}-neutral)`}
                    stroke="var(--color-bodymap-stroke-neutral)"
                    strokeOpacity="0.32"
                    strokeWidth="0.85"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}
              </g>
            );
          }

          const item = muscles[muscleId];
          const baseColor = getReadinessColor(item?.readinessPct ?? 85);
          const isSelected = selectedMuscle === muscleId;
          const isOtherSelected = selectedMuscle !== null && !isSelected;

          return (
            <g
              key={part.slug}
              role="button"
              tabIndex={0}
              aria-label={`${item.label}: ${item.readinessPct}% recovered (${item.statusLabel})`}
              aria-pressed={isSelected}
              onClick={() => onSelectMuscle(muscleId)}
              onKeyDown={(e: KeyboardEvent<SVGGElement>) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectMuscle(muscleId);
                }
              }}
              className="ww-muscle-group cursor-pointer hover:opacity-100 focus:outline-none"
              style={{ opacity: isOtherSelected ? 0.86 : 1 }}
            >
              {part.paths.map((d, idx) => (
                <path
                  key={`${part.slug}-${idx}`}
                  d={d}
                  className="ww-muscle-path"
                  fill={
                    isSelected
                      ? `url(#${prefix}-muscle-sel-${muscleId})`
                      : `url(#${prefix}-muscle-${muscleId})`
                  }
                  stroke={isSelected ? shadeHex(baseColor, 0.2) : 'var(--color-bodymap-stroke-muscle)'}
                  strokeOpacity={isSelected ? 0.5 : 0.28}
                  strokeWidth={isSelected ? '1.3' : '0.85'}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ))}
            </g>
          );
        })}

        {/* Crisp, understated outer body silhouette contour */}
        {outlinePath && (
          <path
            d={outlinePath}
            fill="none"
            stroke="var(--color-bodymap-stroke-outline)"
            strokeOpacity="0.65"
            strokeWidth="1.2"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
            pointerEvents="none"
          />
        )}
      </svg>

      <figcaption className="mt-1.5 text-xs font-medium tracking-wide uppercase text-lavender">
        {side === 'front' ? 'Front' : 'Back'}
      </figcaption>
    </figure>
  );
}

export function BodyMap({ muscles, selectedMuscle, onSelectMuscle }: BodyMapProps) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-6 items-center justify-items-center py-1">
      <AnatomicalFigure
        side="front"
        viewBox={FRONT_VIEWBOX}
        outlinePath={FRONT_SILHOUETTE_OUTLINE}
        parts={BODY_FRONT_PARTS}
        slugMap={FRONT_SLUG_TO_MUSCLE}
        muscles={muscles}
        selectedMuscle={selectedMuscle}
        onSelectMuscle={onSelectMuscle}
      />
      <AnatomicalFigure
        side="back"
        viewBox={BACK_VIEWBOX}
        outlinePath={BACK_SILHOUETTE_OUTLINE}
        parts={BODY_BACK_PARTS}
        slugMap={BACK_SLUG_TO_MUSCLE}
        muscles={muscles}
        selectedMuscle={selectedMuscle}
        onSelectMuscle={onSelectMuscle}
      />
    </div>
  );
}
