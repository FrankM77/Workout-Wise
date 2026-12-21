import { DEFAULT_LOCATION_EQUIPMENT } from '@/data/metadata';
import type { CompletedWorkout, ExerciseProgression, PlanSettings } from '@/models/types';
import { getDaysAgoISO } from '@/utils/dateUtils';

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  goal: 'build_muscle',
  limitations: [],
  trainingFrequency: 3,
  durationMinutes: 60,
  experience: 'advanced',
  workoutFormat: 'full_body',
  activeLocation: 'gym',
  locationEquipment: {
    gym: [...DEFAULT_LOCATION_EQUIPMENT.gym],
    hotel: [...DEFAULT_LOCATION_EQUIPMENT.hotel],
    home: [...DEFAULT_LOCATION_EQUIPMENT.home],
    no_equipment: [...DEFAULT_LOCATION_EQUIPMENT.no_equipment],
  },
  customEquipmentByLocation: {
    gym: ['Trap Bar'],
    hotel: [],
    home: [],
    no_equipment: ['Wall Support', 'Open Floor'],
  },
};

/**
 * Sample completed workouts demonstrating history, volume tracking,
 * and realistic muscle readiness (recent Upper Pull creates orange/red
 * fatigue on upper back & rear delts while chest/legs are fresh green).
 */
export function createSampleHistory(now: Date = new Date()): CompletedWorkout[] {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 60 * 60 * 1000).toISOString();

  return [
    {
      id: 'sample-w-1',
      title: 'Upper Pull',
      completedAt: hoursAgo(14),
      dateISO: getDaysAgoISO(1, now),
      durationMinutes: 60,
      totalVolumeLb: 14440,
      exerciseCount: 7,
      locationId: 'gym',
      averageEffort: 8.2,
      exercises: [
        {
          exerciseId: 'barbell_bent_row',
          name: 'Barbell Bent-Over Row',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 32,
          topWeightLb: 155,
          volumeLb: 4960,
          effortRating: 8,
        },
        {
          exerciseId: 'cable_lat_pulldown',
          name: 'Cable Lat Pulldown',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 40,
          topWeightLb: 140,
          volumeLb: 5600,
          effortRating: 8,
        },
        {
          exerciseId: 'cable_face_pull',
          name: 'Cable Face Pull',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 52,
          topWeightLb: 55,
          volumeLb: 2860,
          effortRating: 9,
        },
        {
          exerciseId: 'db_hammer_curl',
          name: 'Dumbbell Hammer Curl',
          trackingType: 'weight_reps',
          setsCompleted: 3,
          totalReps: 30,
          topWeightLb: 34,
          volumeLb: 1020,
          effortRating: 8,
        },
      ],
    },
    {
      id: 'sample-w-2',
      title: 'Lower Pull',
      completedAt: hoursAgo(64),
      dateISO: getDaysAgoISO(3, now),
      durationMinutes: 58,
      totalVolumeLb: 15920,
      exerciseCount: 7,
      locationId: 'gym',
      averageEffort: 7.8,
      exercises: [
        {
          exerciseId: 'barbell_deadlift',
          name: 'Deadlift',
          trackingType: 'weight_reps',
          setsCompleted: 5,
          totalReps: 30,
          topWeightLb: 225,
          volumeLb: 6750,
          effortRating: 8,
        },
        {
          exerciseId: 'barbell_rdl',
          name: 'Barbell Romanian Deadlift',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 32,
          topWeightLb: 185,
          volumeLb: 5920,
          effortRating: 8,
        },
        {
          exerciseId: 'bulgarian_split_squat',
          name: 'Bulgarian Split Squat',
          trackingType: 'weight_reps',
          setsCompleted: 3,
          totalReps: 30,
          topWeightLb: 50,
          volumeLb: 1500,
          effortRating: 7,
        },
        {
          exerciseId: 'standing_calf_raise',
          name: 'Standing Calf Raise',
          trackingType: 'weight_reps',
          setsCompleted: 3,
          totalReps: 35,
          topWeightLb: 50,
          volumeLb: 1750,
          effortRating: 8,
        },
      ],
    },
    {
      id: 'sample-w-3',
      title: 'Upper Push',
      completedAt: hoursAgo(112),
      dateISO: getDaysAgoISO(5, now),
      durationMinutes: 60,
      totalVolumeLb: 12580,
      exerciseCount: 8,
      locationId: 'gym',
      averageEffort: 7.5,
      exercises: [
        {
          exerciseId: 'barbell_incline_bench',
          name: 'Barbell Incline Bench Press',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 32,
          topWeightLb: 135,
          volumeLb: 4320,
          effortRating: 7,
        },
        {
          exerciseId: 'barbell_overhead_press',
          name: 'Barbell Overhead Press',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 32,
          topWeightLb: 110,
          volumeLb: 3520,
          effortRating: 8,
        },
        {
          exerciseId: 'db_incline_press',
          name: 'Dumbbell Incline Press',
          trackingType: 'weight_reps',
          setsCompleted: 3,
          totalReps: 30,
          topWeightLb: 65,
          volumeLb: 1950,
          effortRating: 7,
        },
        {
          exerciseId: 'cable_triceps_pushdown',
          name: 'Cable Triceps Pushdown',
          trackingType: 'weight_reps',
          setsCompleted: 4,
          totalReps: 44,
          topWeightLb: 65,
          volumeLb: 2790,
          effortRating: 8,
        },
      ],
    },
  ];
}

export function createSampleProgressions(now: Date = new Date()): Record<string, ExerciseProgression> {
  const iso = now.toISOString();
  return {
    barbell_incline_bench: {
      exerciseId: 'barbell_incline_bench',
      recommendedWeightLb: 140,
      recommendedReps: 8,
      lastEffort: 7,
      lastPerformedAt: iso,
      lastNote: 'Effort 7/10 last session — nudged target +5 lb.',
    },
    barbell_deadlift: {
      exerciseId: 'barbell_deadlift',
      recommendedWeightLb: 230,
      recommendedReps: 6,
      lastEffort: 8,
      lastPerformedAt: iso,
      lastNote: 'Solid effort (8/10) — steady +5 lb progression.',
    },
  };
}
