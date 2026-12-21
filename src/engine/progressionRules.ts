import type {
  ExerciseDefinition,
  ExerciseProgression,
  PlannedSet,
  RecoverySummary,
} from '@/models/types';

export interface ProgressionRuleSpec {
  effortRange: string;
  label: string;
  weightedRule: string;
  bodyweightRule: string;
  intent: string;
}

export const EFFORT_PROGRESSION_RULES: ProgressionRuleSpec[] = [
  {
    effortRange: '0 – 4',
    label: 'Easy',
    weightedRule: '+2× increment (+10 lb compounds / +5 lb isolations)',
    bodyweightRule: '+2 reps per set (or +10 s timed)',
    intent: 'Close the gap quickly when weight feels too light.',
  },
  {
    effortRange: '5 – 7',
    label: 'Productive',
    weightedRule: '+1× increment (+5 lb compounds / +2.5 lb isolations)',
    bodyweightRule: '+1 rep per set (or +5 s timed)',
    intent: 'Steady progressive overload when target reps are hit cleanly.',
  },
  {
    effortRange: '8',
    label: 'Solid Working',
    weightedRule: '+1× increment on compounds if all reps hit; hold isolations',
    bodyweightRule: 'Hold target prescription to solidify control',
    intent: 'High stimulus while keeping technique crisp.',
  },
  {
    effortRange: '9',
    label: 'Near Max',
    weightedRule: 'Hold weight & reps to consolidate strength',
    bodyweightRule: 'Hold reps to avoid technical breakdown',
    intent: 'Absorb recent gains before pushing load higher.',
  },
  {
    effortRange: '10',
    label: 'Max Effort',
    weightedRule: 'Trim load −5% (nearest 2.5 lb) next session',
    bodyweightRule: 'Trim −1 rep (or −5 s) next session',
    intent: 'Autoregulated micro-deload to protect recovery and joints.',
  },
];

export const RECOVERY_MODULATION_RULES = [
  {
    range: '70 – 100%',
    status: 'Rested / Ready',
    color: '#67c873',
    effect: 'Full planned sets and normal load/rep progression.',
  },
  {
    range: '52 – 69%',
    status: 'Moderate',
    color: '#e5d46e',
    effect: 'Full sets, but holds load flat instead of pushing a jump.',
  },
  {
    range: '34 – 51%',
    status: 'Recovering',
    color: '#ec8e4b',
    effect: 'Trims −1 working set on primary lifts targeting that muscle.',
  },
  {
    range: '0 – 33%',
    status: 'Needs Recovery',
    color: '#e65a5a',
    effect: 'Deprioritized in session selection in favor of fresher muscles.',
  },
] as const;

export interface ProgressionEvaluation {
  progression: ExerciseProgression;
  deltaLabel: string;
  nextPrescriptionLabel: string;
  direction: 'up' | 'hold' | 'deload';
}

/**
 * Deterministic, transparent progression engine combining:
 * 1) Effort rating (0–10 RPE)
 * 2) Logged weight & rep completion vs. target reps
 * 3) Optional current muscle readiness context
 */
export function evaluateExerciseProgression(
  exercise: ExerciseDefinition,
  completedSets: PlannedSet[],
  effortRating: number,
  recovery?: RecoverySummary,
  nowISO: string = new Date().toISOString(),
): ProgressionEvaluation {
  const doneSets = completedSets.filter((s) => s.completed);
  const referenceSets = doneSets.length > 0 ? doneSets : completedSets;

  const topWeight = referenceSets.reduce((max, s) => Math.max(max, s.actualWeightLb), 0);
  const avgReps =
    referenceSets.length > 0
      ? Math.round(referenceSets.reduce((sum, s) => sum + s.actualReps, 0) / referenceSets.length)
      : 8;
  const targetReps = referenceSets[0]?.targetReps ?? avgReps;
  const hitAllTargetReps = referenceSets.every((s) => s.actualReps >= s.targetReps);
  const missedTargetClearly = avgReps <= targetReps - 2;
  const exceededRepsByTwo = avgReps >= targetReps + 2;

  const isWeighted = exercise.trackingType === 'weight_reps';
  const isTimed = exercise.trackingType === 'timed';
  const inc = exercise.weightIncrementLb || 5;

  // Check if primary muscles are currently moderate/recovering (< 70%)
  const minPrimaryReadiness = recovery
    ? Math.min(...exercise.primaryMuscles.map((m) => recovery.muscles[m]?.readinessPct ?? 90))
    : 90;
  const recoveryCapped = minPrimaryReadiness < 70;

  let nextWeight = topWeight;
  let nextReps = avgReps;
  let direction: 'up' | 'hold' | 'deload' = 'hold';
  let deltaLabel = 'Hold target';
  let note = 'Holding target load to consolidate clean reps.';

  if (effortRating >= 10) {
    direction = 'deload';
    if (isWeighted && topWeight > inc * 2) {
      nextWeight = Math.max(inc, Math.round((topWeight * 0.95) / 2.5) * 2.5);
      const diff = Math.round((topWeight - nextWeight) * 10) / 10;
      deltaLabel = `−${diff} lb micro-deload`;
      note = `Max effort (10/10) — trimmed target to ${nextWeight} lb (−${diff} lb) to protect recovery.`;
    } else if (isTimed) {
      nextReps = Math.max(15, avgReps - 5);
      deltaLabel = '−5 s recovery trim';
      note = 'Max effort (10/10) — trimmed hold duration by 5 s next session.';
    } else {
      nextReps = Math.max(5, avgReps - 1);
      deltaLabel = '−1 rep recovery trim';
      note = 'Max effort (10/10) — eased target by 1 rep to keep form crisp.';
    }
  } else if (effortRating === 9) {
    direction = 'hold';
    deltaLabel = 'Hold load';
    note = 'Near-max effort (9/10) — holding target next session to consolidate strength.';
  } else if (missedTargetClearly) {
    direction = 'hold';
    nextReps = targetReps;
    deltaLabel = 'Hold until target reps hit';
    note = `Logged ${avgReps} avg reps vs ${targetReps} target — holding load until full reps are met.`;
  } else if (effortRating <= 4) {
    direction = 'up';
    if (isWeighted) {
      const jump = recoveryCapped ? inc : inc * 2;
      nextWeight = topWeight + jump;
      deltaLabel = `+${jump} lb`;
      note = `Effort ${effortRating}/10 felt easy — increased next target by +${jump} lb.`;
    } else if (isTimed) {
      nextReps = avgReps + 10;
      deltaLabel = '+10 s';
      note = `Effort ${effortRating}/10 felt easy — extended next hold by +10 s.`;
    } else {
      nextReps = avgReps + 2;
      deltaLabel = '+2 reps';
      note = `Effort ${effortRating}/10 felt easy — added +2 reps per set next time.`;
    }
  } else if (effortRating <= 7) {
    if (recoveryCapped) {
      direction = 'hold';
      deltaLabel = 'Hold (recovery cap)';
      note = `Effort ${effortRating}/10 was productive — holding load while primary muscles recover.`;
    } else if (isWeighted) {
      const jump = exceededRepsByTwo ? inc * 2 : inc;
      direction = 'up';
      nextWeight = topWeight + jump;
      deltaLabel = `+${jump} lb`;
      note = exceededRepsByTwo
        ? `Exceeded reps at effort ${effortRating}/10 — bumped next target by +${jump} lb.`
        : `Effort ${effortRating}/10 in sweet spot — nudged next target by +${jump} lb.`;
    } else if (isTimed) {
      direction = 'up';
      nextReps = avgReps + 5;
      deltaLabel = '+5 s';
      note = `Effort ${effortRating}/10 in sweet spot — added +5 s next session.`;
    } else {
      direction = 'up';
      nextReps = avgReps + 1;
      deltaLabel = '+1 rep';
      note = `Effort ${effortRating}/10 in sweet spot — added +1 rep next session.`;
    }
  } else {
    // Effort === 8
    if (isWeighted && exercise.isCompound && hitAllTargetReps && !recoveryCapped) {
      direction = 'up';
      nextWeight = topWeight + inc;
      deltaLabel = `+${inc} lb`;
      note = `Solid effort (8/10) with all reps hit — scheduled +${inc} lb next session.`;
    } else {
      direction = 'hold';
      deltaLabel = 'Hold target';
      note = 'Solid effort (8/10) — holding target to build clean consistency.';
    }
  }

  const nextPrescriptionLabel = isWeighted
    ? `${nextReps} reps @ ${nextWeight} lb`
    : isTimed
      ? `${nextReps} s hold`
      : `${nextReps} reps`;

  return {
    progression: {
      exerciseId: exercise.id,
      recommendedWeightLb: nextWeight,
      recommendedReps: nextReps,
      lastEffort: effortRating,
      lastPerformedAt: nowISO,
      lastNote: note,
    },
    deltaLabel,
    nextPrescriptionLabel,
    direction,
  };
}
