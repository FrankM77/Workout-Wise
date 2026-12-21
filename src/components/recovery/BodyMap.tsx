import { getReadinessColor } from '@/engine/recoveryEngine';
import type { MuscleGroupId, MuscleReadinessItem } from '@/models/types';

interface BodyMapProps {
  muscles: Record<MuscleGroupId, MuscleReadinessItem>;
  selectedMuscle: MuscleGroupId | null;
  onSelectMuscle: (id: MuscleGroupId) => void;
}

export function BodyMap({ muscles, selectedMuscle, onSelectMuscle }: BodyMapProps) {
  const fillFor = (id: MuscleGroupId) => getReadinessColor(muscles[id]?.readinessPct ?? 85);

  const muscleProps = (id: MuscleGroupId) => {
    const isSelected = selectedMuscle === id;
    const item = muscles[id];
    return {
      fill: fillFor(id),
      fillOpacity: isSelected ? 1 : 0.88,
      stroke: isSelected ? '#ffffff' : '#1b1b26',
      strokeWidth: isSelected ? 2 : 1.1,
      role: 'button' as const,
      tabIndex: 0,
      'aria-label': `${item.label}: ${item.readinessPct}% ready (${item.statusLabel})`,
      className: 'cursor-pointer transition-opacity hover:opacity-100 focus:outline-none',
      onClick: () => onSelectMuscle(id),
      onKeyDown: (e: React.KeyboardEvent<SVGElement>) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectMuscle(id);
        }
      },
    };
  };

  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-6 items-center justify-items-center py-2">
      {/* FRONT FIGURE */}
      <figure className="flex flex-col items-center w-full max-w-[168px]">
        <svg viewBox="0 0 180 370" className="w-full h-auto drop-shadow-[0_10px_20px_rgba(0,0,0,0.4)]">
          {/* Silhouette Base (Head, Neck, Hands, Feet) */}
          <g fill="#5b5c70" stroke="#1e1e2b" strokeWidth="1.2">
            {/* Head */}
            <ellipse cx="90" cy="27" rx="14" ry="17" />
            {/* Neck */}
            <path d="M82 42 L98 42 L101 56 L79 56 Z" />
            {/* Hands */}
            <ellipse cx="26" cy="196" rx="5.5" ry="10" />
            <ellipse cx="154" cy="196" rx="5.5" ry="10" />
            {/* Pelvis / Knees / Feet base */}
            <path d="M68 176 L112 176 L108 196 L94 202 L86 202 L72 196 Z" />
            <ellipse cx="73" cy="272" rx="8" ry="8" />
            <ellipse cx="107" cy="272" rx="8" ry="8" />
            <path d="M64 344 L78 344 L80 356 L60 356 Z" />
            <path d="M102 344 L116 344 L120 356 L100 356 Z" />
          </g>

          {/* Front Shoulders (Delts) */}
          <g {...muscleProps('front_delts')}>
            <path d="M53 60 C44 63 40 76 42 88 L56 84 L60 63 Z" />
            <path d="M127 60 C136 63 140 76 138 88 L124 84 L120 63 Z" />
          </g>

          {/* Chest (Pectorals) */}
          <g {...muscleProps('chest')}>
            <path d="M60 62 L88 64 L88 96 C75 98 63 94 58 84 Z" />
            <path d="M120 62 L92 64 L92 96 C105 98 117 94 122 84 Z" />
          </g>

          {/* Biceps */}
          <g {...muscleProps('biceps')}>
            <path d="M42 90 L55 88 L50 134 L38 130 Z" />
            <path d="M138 90 L125 88 L130 134 L142 130 Z" />
          </g>

          {/* Forearms */}
          <g {...muscleProps('forearms')}>
            <path d="M38 133 L49 136 L34 184 L25 181 Z" />
            <path d="M142 133 L131 136 L146 184 L155 181 Z" />
          </g>

          {/* Core / Abs */}
          <g {...muscleProps('core')}>
            {/* Rectus abdominis blocks + obliques */}
            <path d="M65 98 L88 99 L88 173 L70 172 C66 150 64 122 65 98 Z" />
            <path d="M115 98 L92 99 L92 173 L110 172 C114 150 116 122 115 98 Z" />
            <line x1="72" y1="118" x2="108" y2="118" stroke="#1b1b26" strokeWidth="1" strokeOpacity="0.65" />
            <line x1="73" y1="138" x2="107" y2="138" stroke="#1b1b26" strokeWidth="1" strokeOpacity="0.65" />
            <line x1="74" y1="156" x2="106" y2="156" stroke="#1b1b26" strokeWidth="1" strokeOpacity="0.65" />
          </g>

          {/* Quads */}
          <g {...muscleProps('quads')}>
            <path d="M66 185 L87 196 L83 266 L64 264 C59 236 60 208 66 185 Z" />
            <path d="M114 185 L93 196 L97 266 L116 264 C121 236 120 208 114 185 Z" />
          </g>

          {/* Lower legs / Anterior calves */}
          <g {...muscleProps('calves')}>
            <path d="M64 281 L81 281 L78 342 L66 342 C62 320 62 298 64 281 Z" />
            <path d="M99 281 L116 281 C118 298 118 320 114 342 L102 342 Z" />
          </g>
        </svg>
        <figcaption className="mt-1.5 text-xs font-medium tracking-wide uppercase text-lavender">
          Front
        </figcaption>
      </figure>

      {/* BACK FIGURE */}
      <figure className="flex flex-col items-center w-full max-w-[168px]">
        <svg viewBox="0 0 180 370" className="w-full h-auto drop-shadow-[0_10px_20px_rgba(0,0,0,0.4)]">
          {/* Silhouette Base */}
          <g fill="#5b5c70" stroke="#1e1e2b" strokeWidth="1.2">
            <ellipse cx="90" cy="27" rx="14" ry="17" />
            <path d="M82 42 L98 42 L102 54 L78 54 Z" />
            <ellipse cx="26" cy="196" rx="5.5" ry="10" />
            <ellipse cx="154" cy="196" rx="5.5" ry="10" />
            <ellipse cx="73" cy="272" rx="8" ry="7" />
            <ellipse cx="107" cy="272" rx="8" ry="7" />
            <path d="M64 344 L78 344 L80 356 L62 356 Z" />
            <path d="M102 344 L116 344 L118 356 L100 356 Z" />
          </g>

          {/* Upper Back / Traps */}
          <g {...muscleProps('upper_back')}>
            <path d="M77 52 L103 52 L120 68 L90 118 L60 68 Z" />
          </g>

          {/* Rear Shoulders */}
          <g {...muscleProps('rear_delts')}>
            <path d="M55 62 C44 65 40 77 42 90 L57 87 L62 67 Z" />
            <path d="M125 62 C136 65 140 77 138 90 L123 87 L118 67 Z" />
          </g>

          {/* Lats */}
          <g {...muscleProps('lats')}>
            <path d="M60 74 L87 118 L85 144 L67 138 C60 118 57 96 60 74 Z" />
            <path d="M120 74 L93 118 L95 144 L113 138 C120 118 123 96 120 74 Z" />
          </g>

          {/* Triceps */}
          <g {...muscleProps('triceps')}>
            <path d="M42 92 L56 90 L50 135 L38 131 Z" />
            <path d="M138 92 L124 90 L130 135 L142 131 Z" />
          </g>

          {/* Forearms (Back) */}
          <g {...muscleProps('forearms')}>
            <path d="M38 134 L49 137 L34 184 L25 181 Z" />
            <path d="M142 134 L131 137 L146 184 L155 181 Z" />
          </g>

          {/* Lower Back */}
          <g {...muscleProps('lower_back')}>
            <path d="M70 140 L89 144 L110 140 L108 168 L72 168 Z" />
          </g>

          {/* Glutes */}
          <g {...muscleProps('glutes')}>
            <path d="M66 170 L89 170 L89 208 C75 210 64 202 62 188 Z" />
            <path d="M114 170 L91 170 L91 208 C105 210 116 202 118 188 Z" />
          </g>

          {/* Hamstrings */}
          <g {...muscleProps('hamstrings')}>
            <path d="M64 205 L88 210 L83 266 L64 265 C60 244 61 222 64 205 Z" />
            <path d="M116 205 L92 210 L97 266 L116 265 C120 244 119 222 116 205 Z" />
          </g>

          {/* Calves (Posterior) */}
          <g {...muscleProps('calves')}>
            <path d="M64 280 L82 280 C84 302 82 324 77 342 L67 342 C61 322 60 300 64 280 Z" />
            <path d="M98 280 L116 280 C120 300 119 322 113 342 L103 342 C98 324 96 302 98 280 Z" />
          </g>
        </svg>
        <figcaption className="mt-1.5 text-xs font-medium tracking-wide uppercase text-lavender">
          Back
        </figcaption>
      </figure>
    </div>
  );
}
