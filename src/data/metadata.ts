import type {
  EquipmentId,
  ExperienceLevel,
  GoalId,
  LimitationId,
  LocationId,
  MuscleGroupId,
  WorkoutFormat,
} from '@/models/types';

export const LOCATION_META: Record<
  LocationId,
  { id: LocationId; label: string; shortLabel: string; description: string }
> = {
  gym: {
    id: 'gym',
    label: 'Gym',
    shortLabel: 'Gym',
    description: 'Full commercial or strength gym setup',
  },
  hotel: {
    id: 'hotel',
    label: 'Hotel',
    shortLabel: 'Hotel',
    description: 'Compact dumbbells, bench, and cable station',
  },
  home: {
    id: 'home',
    label: 'Home',
    shortLabel: 'Home',
    description: 'Personal home gym gear and free weights',
  },
  no_equipment: {
    id: 'no_equipment',
    label: 'No equipment',
    shortLabel: 'No equipment',
    description: 'Bodyweight and calisthenics anywhere',
  },
};

export const LOCATION_ORDER: LocationId[] = ['gym', 'hotel', 'home', 'no_equipment'];

export const EDITABLE_EQUIPMENT_LIST: Array<{ id: EquipmentId; label: string }> = [
  { id: 'barbell', label: 'Barbell' },
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'cable', label: 'Cable' },
  { id: 'bench', label: 'Bench' },
  { id: 'squat_rack', label: 'Squat Rack' },
  { id: 'pullup_bar', label: 'Pull-up Bar' },
  { id: 'kettlebells', label: 'Kettlebells' },
  { id: 'bands', label: 'Resistance Bands' },
  { id: 'machines', label: 'Machines' },
  { id: 'jump_rope', label: 'Jump Rope' },
];

export const EQUIPMENT_LABELS: Record<EquipmentId, string> = {
  barbell: 'Barbell',
  dumbbells: 'Dumbbells',
  cable: 'Cable',
  bench: 'Bench',
  squat_rack: 'Squat Rack',
  pullup_bar: 'Pull-up Bar',
  kettlebells: 'Kettlebells',
  bands: 'Resistance Bands',
  machines: 'Machines',
  jump_rope: 'Jump Rope',
  bodyweight: 'Bodyweight (No equipment)',
};

export const DEFAULT_LOCATION_EQUIPMENT: Record<LocationId, EquipmentId[]> = {
  gym: ['barbell', 'dumbbells', 'cable', 'bench', 'squat_rack', 'pullup_bar', 'machines', 'jump_rope'],
  hotel: ['dumbbells', 'bench', 'cable', 'jump_rope'],
  home: ['dumbbells', 'bench', 'pullup_bar', 'kettlebells', 'bands'],
  no_equipment: ['bodyweight'],
};

export const GOAL_OPTIONS: Array<{ id: GoalId; label: string; description: string }> = [
  {
    id: 'build_muscle',
    label: 'Build Muscle',
    description: 'Hypertrophy-focused rep ranges (6–12) and balanced volume.',
  },
  {
    id: 'build_strength',
    label: 'Build Strength',
    description: 'Heavier compound lifts (3–6 reps) with longer rest intervals.',
  },
  {
    id: 'athletic_conditioning',
    label: 'Athletic Conditioning',
    description: 'Higher-output work capacity, explosive patterns, and shorter rest.',
  },
  {
    id: 'maintain',
    label: 'Maintain & Recover',
    description: 'Sustainable strength maintenance with lower systemic fatigue.',
  },
];

export const LIMITATION_OPTIONS: Array<{ id: LimitationId; label: string; detail: string }> = [
  { id: 'lower_back', label: 'Lower Back', detail: 'Avoids heavy axial spinal loading and deep lumbar shear.' },
  { id: 'shoulders', label: 'Shoulders', detail: 'Avoids heavy overhead pressing and deep shoulder extension.' },
  { id: 'knees', label: 'Knees', detail: 'Prioritizes hip-dominant work over deep knee-flexion loads.' },
  { id: 'wrists', label: 'Wrists', detail: 'Avoids loaded wrist extension like handstands and narrow curls.' },
  { id: 'elbows', label: 'Elbows', detail: 'Reduces high-torque skullcrushers and heavy straight-bar curls.' },
  { id: 'hips', label: 'Hips', detail: 'Avoids deep end-range hip flexion under heavy load.' },
];

export const EXPERIENCE_OPTIONS: Array<{ id: ExperienceLevel; label: string; description: string }> = [
  { id: 'beginner', label: 'Beginner', description: 'Foundational movement patterns and moderate weekly sets.' },
  { id: 'intermediate', label: 'Intermediate', description: 'Structured progressive overload and split specialization.' },
  { id: 'advanced', label: 'Advanced', description: 'Higher working volume, autoregulated RPE, and technical lifts.' },
];

export const FORMAT_OPTIONS: Array<{ id: WorkoutFormat; label: string; description: string }> = [
  { id: 'full_body', label: 'Full Body', description: 'Balanced total-body sessions anchored by compound lifts.' },
  { id: 'upper_lower', label: 'Upper / Lower', description: 'Alternating upper and lower body training days.' },
  { id: 'push_pull_legs', label: 'Push / Pull / Legs', description: 'Dedicated push, pull, and lower sessions.' },
  { id: 'auto', label: 'Recovery-Led', description: 'Automatically targets your freshest muscle groups each day.' },
];

export const DURATION_OPTIONS = [30, 45, 60, 75, 90] as const;
export const FREQUENCY_OPTIONS = [2, 3, 4, 5, 6] as const;

export const MUSCLE_META: Record<
  MuscleGroupId,
  { id: MuscleGroupId; label: string; region: 'upper_push' | 'upper_pull' | 'lower' | 'core' }
> = {
  chest: { id: 'chest', label: 'Chest', region: 'upper_push' },
  front_delts: { id: 'front_delts', label: 'Shoulders', region: 'upper_push' },
  rear_delts: { id: 'rear_delts', label: 'Rear Delts', region: 'upper_pull' },
  upper_back: { id: 'upper_back', label: 'Upper Back', region: 'upper_pull' },
  lats: { id: 'lats', label: 'Lats', region: 'upper_pull' },
  biceps: { id: 'biceps', label: 'Biceps', region: 'upper_pull' },
  triceps: { id: 'triceps', label: 'Triceps', region: 'upper_push' },
  forearms: { id: 'forearms', label: 'Forearms', region: 'upper_pull' },
  core: { id: 'core', label: 'Core', region: 'core' },
  lower_back: { id: 'lower_back', label: 'Lower Back', region: 'lower' },
  glutes: { id: 'glutes', label: 'Glutes', region: 'lower' },
  quads: { id: 'quads', label: 'Quads', region: 'lower' },
  hamstrings: { id: 'hamstrings', label: 'Hamstrings', region: 'lower' },
  calves: { id: 'calves', label: 'Calves', region: 'lower' },
};

export function getGoalLabel(id: GoalId): string {
  return GOAL_OPTIONS.find((g) => g.id === id)?.label ?? 'Build Muscle';
}

export function getExperienceLabel(id: ExperienceLevel): string {
  return EXPERIENCE_OPTIONS.find((e) => e.id === id)?.label ?? 'Advanced';
}

export function getFormatLabel(id: WorkoutFormat): string {
  return FORMAT_OPTIONS.find((f) => f.id === id)?.label ?? 'Full Body';
}

export function formatLimitationsSummary(limitations: LimitationId[]): string {
  if (limitations.length === 0) return 'None';
  const labels = limitations.map(
    (id) => LIMITATION_OPTIONS.find((item) => item.id === id)?.label ?? id,
  );
  if (labels.length <= 2) return labels.join(', ');
  return `${labels[0]}, ${labels[1]} +${labels.length - 2}`;
}
