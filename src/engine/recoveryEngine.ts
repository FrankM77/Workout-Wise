import { EXERCISE_MAP } from '@/data/exercises';
import { MUSCLE_META } from '@/data/metadata';
import type {
  CompletedWorkout,
  MuscleGroupId,
  MuscleReadinessItem,
  ReadinessTier,
  RecoverySummary,
  SessionFocus,
  WorkoutFormat,
} from '@/models/types';

/**
 * Single source of truth for the recovery engine lookback horizon (5 days).
 * Shared with Firestore workout queries so recovery never starves due to pagination.
 */
export const RECOVERY_LOOKBACK_HOURS = 120;

const ALL_MUSCLES: MuscleGroupId[] = [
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

export function getReadinessTier(pct: number): { tier: ReadinessTier; label: string } {
  if (pct >= 85) return { tier: 'rested', label: 'Rested' };
  if (pct >= 70) return { tier: 'ready', label: 'Ready' };
  if (pct >= 52) return { tier: 'moderate', label: 'Moderate' };
  if (pct >= 34) return { tier: 'recovering', label: 'Recovering' };
  return { tier: 'needs_recovery', label: 'Needs recovery' };
}

/**
 * Smooth color interpolation matching the Workout Wise recovery palette:
 * Green (#5cc976) -> Yellow-Green (#a5d460) -> Pale Yellow (#e8db7d)
 * -> Warm Orange (#f0944d) -> Coral-Red (#e85858)
 */
export function getReadinessColor(pct: number): string {
  const clamped = Math.max(0, Math.min(100, pct));
  if (clamped >= 85) return '#67c873';
  if (clamped >= 70) return '#a4d161';
  if (clamped >= 52) return '#e5d46e';
  if (clamped >= 34) return '#ec8e4b';
  return '#e65a5a';
}

function formatHoursAgo(hoursAgo: number | null): string {
  if (hoursAgo === null) return 'Not recently trained';
  if (hoursAgo < 2) return 'Just trained';
  if (hoursAgo < 24) return `${Math.round(hoursAgo)}h ago`;
  const days = Math.round(hoursAgo / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

/**
 * Nonlinear physiological effort multiplier (0-10 RPE scale).
 * True near-failure and max-effort sets (RPE 9-10) generate substantially higher
 * acute local fatigue than easy or moderate sets.
 */
const EFFORT_FATIGUE_MULTIPLIER = [
  0.45, 0.5, 0.56, 0.62, 0.7, 0.8, 0.92, 1.05, 1.22, 1.45, 1.72,
] as const;

function getEffortMultiplier(effortRating: number | null): number {
  if (effortRating === null) return 1.0;
  const idx = Math.max(0, Math.min(10, Math.round(effortRating)));
  return EFFORT_FATIGUE_MULTIPLIER[idx];
}

function getEffectiveSets(setsCompleted: number): number {
  const clamped = Math.max(0, Math.min(setsCompleted, 8));
  return clamped <= 4 ? clamped : 4 + (clamped - 4) * 0.65;
}

/**
 * Computes estimated per-muscle readiness (0-100%) strictly from completed workouts
 * in history, weighted by recency, completed sets, primary/secondary involvement,
 * and reported effort (0-10) where available.
 */
export function computeRecoverySummary(
  history: CompletedWorkout[],
  workoutFormat: WorkoutFormat = 'full_body',
  now: Date = new Date(),
): RecoverySummary {
  const fatigueByMuscle: Record<MuscleGroupId, number> = Object.fromEntries(
    ALL_MUSCLES.map((m) => [m, 0]),
  ) as Record<MuscleGroupId, number>;

  const lastTrainedHours: Record<MuscleGroupId, number | null> = Object.fromEntries(
    ALL_MUSCLES.map((m) => [m, null]),
  ) as Record<MuscleGroupId, number | null>;

  const applyExerciseFatigue = (
    exerciseId: string,
    setsCompleted: number,
    effortRating: number | null,
    hoursAgo: number,
  ) => {
    const def = EXERCISE_MAP[exerciseId];
    if (!def || setsCompleted <= 0) return;

    const timeDecay = Math.exp(-hoursAgo / 36);
    const setLoad = getEffectiveSets(setsCompleted) * 12.0 * getEffortMultiplier(effortRating);

    for (const muscle of def.primaryMuscles) {
      fatigueByMuscle[muscle] += setLoad * timeDecay;
      if (lastTrainedHours[muscle] === null || hoursAgo < lastTrainedHours[muscle]!) {
        lastTrainedHours[muscle] = hoursAgo;
      }
    }

    for (const muscle of def.secondaryMuscles) {
      fatigueByMuscle[muscle] += setLoad * 0.42 * timeDecay;
      if (lastTrainedHours[muscle] === null || hoursAgo < lastTrainedHours[muscle]!) {
        lastTrainedHours[muscle] = hoursAgo;
      }
    }
  };

  const nowMs = now.getTime();

  // Only completed sessions contribute to estimated recovery
  for (const session of history) {
    const completedMs = new Date(session.completedAt).getTime();
    const hoursAgo = Math.max(0.05, (nowMs - completedMs) / (1000 * 60 * 60));
    if (hoursAgo > RECOVERY_LOOKBACK_HOURS) continue; // Fully recovered beyond lookback window

    for (const ex of session.exercises) {
      if (ex.setsCompleted <= 0) continue;
      applyExerciseFatigue(ex.exerciseId, ex.setsCompleted, ex.effortRating, hoursAgo);
    }
  }

  const muscles = {} as Record<MuscleGroupId, MuscleReadinessItem>;
  for (const muscleId of ALL_MUSCLES) {
    const rawReadiness = Math.round(Math.max(12, Math.min(100, 100 - fatigueByMuscle[muscleId])));
    const { tier, label } = getReadinessTier(rawReadiness);
    const hoursUntilFull =
      rawReadiness >= 88 ? 0 : Math.max(4, Math.round(((88 - rawReadiness) / 88) * 48));

    muscles[muscleId] = {
      muscleId,
      label: MUSCLE_META[muscleId].label,
      region: MUSCLE_META[muscleId].region,
      readinessPct: rawReadiness,
      tier,
      statusLabel: label,
      hoursUntilFull,
      lastTrainedLabel: formatHoursAgo(lastTrainedHours[muscleId]),
    };
  }

  const muscleList = Object.values(muscles);
  const overallScore = Math.round(
    muscleList.reduce((acc, m) => acc + m.readinessPct, 0) / muscleList.length,
  );

  const fatiguedMuscles = muscleList
    .filter((m) => m.readinessPct < 58)
    .sort((a, b) => a.readinessPct - b.readinessPct);

  const readyMuscles = muscleList
    .filter((m) => m.readinessPct >= 75)
    .sort((a, b) => b.readinessPct - a.readinessPct);

  // Region averages to select optimal next training focus
  const avg = (ids: MuscleGroupId[]) =>
    ids.reduce((sum, id) => sum + muscles[id].readinessPct, 0) / ids.length;

  const scores: Record<Exclude<SessionFocus, 'Full Body'>, number> = {
    'Upper Push': avg(['chest', 'front_delts', 'triceps']),
    'Upper Pull': avg(['lats', 'upper_back', 'rear_delts', 'biceps']),
    'Lower Push': avg(['quads', 'glutes', 'calves']),
    'Lower Pull': avg(['hamstrings', 'glutes', 'lower_back']),
  };

  // Avoid repeating the exact same session title as the most recent workout if another focus is similarly fresh
  const lastTitle = history[0]?.title;
  const rankedFocuses = (Object.entries(scores) as Array<[Exclude<SessionFocus, 'Full Body'>, number]>)
    .map(([focus, score]) => ({
      focus,
      adjustedScore: focus === lastTitle ? score - 12 : score,
      rawScore: Math.round(score),
    }))
    .sort((a, b) => b.adjustedScore - a.adjustedScore);

  let recommendedFocus: SessionFocus = rankedFocuses[0].focus;
  let recommendedReason = `${rankedFocuses[0].focus} muscles average ${rankedFocuses[0].rawScore}% readiness.`;

  if (workoutFormat === 'full_body' && overallScore >= 68) {
    // Still surface the cleanest specific focus if one region is notably fatigued, or Upper Push / Full Body
    recommendedFocus = fatiguedMuscles.length >= 2 ? rankedFocuses[0].focus : 'Upper Push';
    recommendedReason =
      fatiguedMuscles.length > 0
        ? `Prioritizes fresh muscle groups while giving ${fatiguedMuscles[0].label.toLowerCase()} extra recovery.`
        : 'All primary regions are primed for a balanced session.';
  } else if (workoutFormat === 'upper_lower') {
    const upperAvg = (scores['Upper Push'] + scores['Upper Pull']) / 2;
    const lowerAvg = (scores['Lower Push'] + scores['Lower Pull']) / 2;
    if (upperAvg >= lowerAvg) {
      recommendedFocus = scores['Upper Push'] >= scores['Upper Pull'] ? 'Upper Push' : 'Upper Pull';
    } else {
      recommendedFocus = scores['Lower Push'] >= scores['Lower Pull'] ? 'Lower Push' : 'Lower Pull';
    }
    recommendedReason = `${recommendedFocus} is your freshest upper/lower split option today.`;
  }

  let headline = 'Readiness: Good';
  if (overallScore >= 85) headline = 'Readiness: Peak';
  else if (overallScore >= 70) headline = 'Readiness: Good';
  else if (overallScore >= 55) headline = 'Readiness: Moderate';
  else headline = 'Readiness: Recovery Needed';

  let detail = 'All major muscle groups are well rested and ready for progressive work.';
  if (fatiguedMuscles.length === 1) {
    detail = `Most muscle groups are ready to train. ${fatiguedMuscles[0].label} needs more recovery.`;
  } else if (fatiguedMuscles.length >= 2) {
    const topTwo = fatiguedMuscles
      .slice(0, 2)
      .map((m) => m.label)
      .join(' and ');
    detail = `Most muscle groups are ready to train. ${topTwo} need more recovery.`;
  }

  return {
    overallScore,
    headline,
    detail,
    fatiguedMuscles,
    readyMuscles,
    recommendedFocus,
    recommendedReason,
    muscles,
  };
}
