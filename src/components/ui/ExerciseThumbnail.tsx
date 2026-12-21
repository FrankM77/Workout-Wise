import type { ExerciseVisualKey } from '@/models/types';

interface ExerciseThumbnailProps {
  visual: ExerciseVisualKey;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function ExerciseThumbnail({
  visual,
  size = 'md',
  className = '',
}: ExerciseThumbnailProps) {
  const dims =
    size === 'sm' ? 'h-11 w-11 rounded-xl' : size === 'lg' ? 'h-16 w-16 rounded-2xl' : 'h-14 w-14 rounded-xl';

  return (
    <div
      className={`${dims} shrink-0 overflow-hidden bg-gradient-to-b from-[#d8d9e2] to-[#b5b7c6] flex items-center justify-center border border-white/10 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" fill="none">
        {/* Subtle studio floor shadow */}
        <ellipse cx="32" cy="56" rx="18" ry="3.2" fill="#171720" fillOpacity="0.16" />

        {visual === 'deadlift' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            {/* Barbell + plates */}
            <line x1="8" y1="49" x2="56" y2="49" strokeWidth="2.8" />
            <rect x="9" y="40" width="5" height="17" rx="1.8" fill="#1b1b26" />
            <rect x="50" y="40" width="5" height="17" rx="1.8" fill="#1b1b26" />
            {/* Lifter hinged silhouette */}
            <circle cx="32" cy="18" r="4.5" fill="#1b1b26" />
            <path d="M32 23 L32 36 M24 27 L40 27 M24 27 L24 47 M40 27 L40 47" strokeWidth="3.5" />
            <path d="M32 36 L26 53 M32 36 L38 53" strokeWidth="4" />
          </g>
        )}

        {visual === 'bench_press' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            {/* Incline/flat bench */}
            <path d="M16 46 L46 37" strokeWidth="4.5" />
            <path d="M22 45 L20 55 M42 39 L44 55" strokeWidth="3" />
            {/* Lifter */}
            <circle cx="43" cy="29" r="4" fill="#1b1b26" />
            <path d="M39 33 L24 41 L15 52" strokeWidth="4" />
            {/* Arms pressing barbell */}
            <path d="M35 34 L35 20" strokeWidth="3.2" />
            <line x1="18" y1="19" x2="52" y2="19" strokeWidth="2.6" />
            <rect x="19" y="13" width="4.5" height="12" rx="1.5" fill="#e74770" stroke="none" />
            <rect x="46.5" y="13" width="4.5" height="12" rx="1.5" fill="#e74770" stroke="none" />
          </g>
        )}

        {visual === 'jump_rope' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            {/* Rope arc */}
            <path d="M18 34 C10 10, 54 10, 46 34" stroke="#e74770" strokeWidth="2" strokeDasharray="3 2" />
            <path d="M18 34 C15 57, 49 57, 46 34" stroke="#1b1b26" strokeWidth="1.8" strokeOpacity="0.6" />
            {/* Jumper */}
            <circle cx="32" cy="17" r="4.2" fill="#1b1b26" />
            <path d="M32 22 L32 37" strokeWidth="4" />
            <path d="M32 26 L21 34 M32 26 L43 34" strokeWidth="3" />
            <path d="M32 37 L28 50 M32 37 L36 50" strokeWidth="3.6" />
          </g>
        )}

        {visual === 'handstand' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            {/* Inverted stacked body */}
            <path d="M30 12 L31 32 M34 12 L33 32" strokeWidth="3.5" />
            <path d="M32 31 L32 43" strokeWidth="4.2" />
            <circle cx="32" cy="48" r="3.8" fill="#1b1b26" />
            <path d="M32 41 L27 54 M32 41 L37 54" strokeWidth="3.2" />
          </g>
        )}

        {visual === 'squat' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="22" x2="52" y2="22" strokeWidth="2.8" />
            <rect x="12" y="15" width="4.5" height="14" rx="1.5" fill="#1b1b26" />
            <rect x="47.5" y="15" width="4.5" height="14" rx="1.5" fill="#1b1b26" />
            <circle cx="32" cy="17" r="4.2" fill="#1b1b26" />
            <path d="M32 22 L30 37 L22 44 L24 54 M30 37 L39 44 L40 54" strokeWidth="3.8" />
          </g>
        )}

        {visual === 'overhead_press' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <line x1="13" y1="12" x2="51" y2="12" strokeWidth="2.8" />
            <rect x="13" y="7" width="4" height="10" rx="1.4" fill="#e74770" stroke="none" />
            <rect x="47" y="7" width="4" height="10" rx="1.4" fill="#e74770" stroke="none" />
            <circle cx="32" cy="21" r="4.2" fill="#1b1b26" />
            <path d="M32 26 L32 41 M25 27 L23 13 M39 27 L41 13" strokeWidth="3.5" />
            <path d="M32 41 L27 54 M32 41 L37 54" strokeWidth="3.8" />
          </g>
        )}

        {visual === 'row' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="43" cy="24" r="4.2" fill="#1b1b26" />
            <path d="M40 28 L25 36 L22 54 M25 36 L34 54" strokeWidth="4" />
            <path d="M36 30 L34 43" strokeWidth="3.4" />
            <line x1="25" y1="45" x2="45" y2="45" strokeWidth="3" />
            <circle cx="26" cy="45" r="4.5" fill="#1b1b26" />
            <circle cx="44" cy="45" r="4.5" fill="#1b1b26" />
          </g>
        )}

        {visual === 'pullup' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="12" x2="52" y2="12" strokeWidth="3.2" />
            <circle cx="32" cy="22" r="4.2" fill="#1b1b26" />
            <path d="M32 27 L32 41 M23 26 L21 13 M41 26 L43 13" strokeWidth="3.5" />
            <path d="M32 41 L29 53 M32 41 L35 53" strokeWidth="3.6" />
          </g>
        )}

        {(visual === 'pushup' || visual === 'dip') && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="46" cy="31" r="4" fill="#1b1b26" />
            <path d="M42 35 L16 49" strokeWidth="4.2" />
            <path d="M41 37 L42 52" strokeWidth="3.4" />
            <line x1="12" y1="53" x2="52" y2="53" strokeWidth="2" strokeOpacity="0.4" />
          </g>
        )}

        {visual === 'lunge' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="33" cy="17" r="4.2" fill="#1b1b26" />
            <path d="M33 22 L33 36" strokeWidth="4" />
            <path d="M33 36 L44 43 L44 54 M33 36 L22 46 L16 54" strokeWidth="3.8" />
            <path d="M33 26 L28 38 M33 26 L38 38" strokeWidth="2.8" />
          </g>
        )}

        {(visual === 'curl' || visual === 'triceps' || visual === 'lateral_raise' || visual === 'face_pull') && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="32" cy="17" r="4.2" fill="#1b1b26" />
            <path d="M32 22 L32 40 M32 40 L27 54 M32 40 L37 54" strokeWidth="3.8" />
            {visual === 'lateral_raise' ? (
              <path d="M32 26 L14 28 M32 26 L50 28" strokeWidth="3.2" />
            ) : visual === 'triceps' ? (
              <path d="M32 25 L26 17 L32 14 M32 25 L38 17 L32 14" strokeWidth="3.2" />
            ) : (
              <path d="M32 26 L23 35 L20 26 M32 26 L41 35 L44 26" strokeWidth="3.2" />
            )}
            <circle cx={visual === 'lateral_raise' ? 13 : 20} cy={visual === 'lateral_raise' ? 28 : 24} r="2.6" fill="#e74770" stroke="none" />
            <circle cx={visual === 'lateral_raise' ? 51 : 44} cy={visual === 'lateral_raise' ? 28 : 24} r="2.6" fill="#e74770" stroke="none" />
          </g>
        )}

        {(visual === 'plank' || visual === 'glute_bridge') && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            {visual === 'glute_bridge' ? (
              <>
                <circle cx="17" cy="48" r="3.8" fill="#1b1b26" />
                <path d="M21 48 L36 34 L46 52" strokeWidth="4.2" />
                <path d="M36 34 L50 26" stroke="#e74770" strokeWidth="3" />
              </>
            ) : (
              <>
                <circle cx="48" cy="36" r="3.8" fill="#1b1b26" />
                <path d="M44 39 L15 44" strokeWidth="4.2" />
                <path d="M42 40 L40 51 L47 51" strokeWidth="3.2" />
              </>
            )}
          </g>
        )}

        {visual === 'calf_raise' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="32" cy="14" r="4" fill="#1b1b26" />
            <path d="M32 19 L32 36 M32 36 L29 50 M32 36 L35 50" strokeWidth="3.8" />
            <rect x="20" y="51" width="24" height="5" rx="1.5" fill="#1b1b26" />
          </g>
        )}

        {visual === 'kettlebell_swing' && (
          <g stroke="#1b1b26" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="28" cy="18" r="4" fill="#1b1b26" />
            <path d="M28 23 L26 38 L22 53 M26 38 L33 53" strokeWidth="3.8" />
            <path d="M28 27 L46 28" strokeWidth="3.2" />
            <circle cx="49" cy="29" r="4.5" fill="#e74770" stroke="none" />
          </g>
        )}
      </svg>
    </div>
  );
}
