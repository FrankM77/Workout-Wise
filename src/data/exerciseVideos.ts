import type { ExerciseVideoReference } from '@/models/types';

/**
 * Manually curated exercise How-to video references keyed by stable ExerciseDefinition.id.
 * - Never performs live YouTube search, scraping, downloading, or re-hosting.
 * - Always renders with autoplay=0 and falls back cleanly to external URL + written instructions.
 */
export const CURATED_EXERCISE_VIDEOS: Partial<Record<string, ExerciseVideoReference>> = {
  barbell_deadlift: {
    provider: 'youtube',
    videoId: 'op9kVnSso6Q',
    title: 'How to Deadlift Properly',
    channel: 'Form Guide',
    duration: '0:42',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=op9kVnSso6Q',
  },
  barbell_incline_bench: {
    provider: 'youtube',
    videoId: 'SrqOu55lrYU',
    title: 'Barbell Incline Bench Press Technique',
    channel: 'Form Guide',
    duration: '0:38',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=SrqOu55lrYU',
  },
  barbell_bench_press: {
    provider: 'youtube',
    videoId: 'rT7DgCr-3pg',
    title: 'Barbell Bench Press Setup & Press',
    channel: 'Form Guide',
    duration: '0:40',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=rT7DgCr-3pg',
  },
  barbell_back_squat: {
    provider: 'youtube',
    videoId: 'ultWZbUMPL8',
    title: 'Barbell Back Squat Mechanics',
    channel: 'Form Guide',
    duration: '0:42',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=ultWZbUMPL8',
  },
  barbell_overhead_press: {
    provider: 'youtube',
    videoId: '2yjwXTZQDDI',
    title: 'Standing Barbell Overhead Press',
    channel: 'Form Guide',
    duration: '0:38',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=2yjwXTZQDDI',
  },
  barbell_bent_row: {
    provider: 'youtube',
    videoId: 'FWJR5Ve8bnQ',
    title: 'Barbell Bent-Over Row Form',
    channel: 'Form Guide',
    duration: '0:38',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=FWJR5Ve8bnQ',
  },
  barbell_rdl: {
    provider: 'youtube',
    videoId: 'jEy_czb3RKA',
    title: 'Romanian Deadlift Hinge Cueing',
    channel: 'Form Guide',
    duration: '0:38',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=jEy_czb3RKA',
  },
  cable_triceps_pushdown: {
    provider: 'youtube',
    videoId: '2-LAMcpzODU',
    title: 'Cable Triceps Pushdown Form',
    channel: 'Form Guide',
    duration: '0:28',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=2-LAMcpzODU',
  },
  cable_lat_pulldown: {
    provider: 'youtube',
    videoId: 'CAwf7n6Luuc',
    title: 'Cable Lat Pulldown Form',
    channel: 'Form Guide',
    duration: '0:34',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=CAwf7n6Luuc',
  },
  cable_face_pull: {
    provider: 'youtube',
    videoId: 'rep-qVOkqgk',
    title: 'Cable Face Pull External Rotation',
    channel: 'Form Guide',
    duration: '0:30',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=rep-qVOkqgk',
  },
  pull_ups: {
    provider: 'youtube',
    videoId: 'eGo4IYlbE5g',
    title: 'Strict Pull-Up Technique',
    channel: 'Form Guide',
    duration: '0:36',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=eGo4IYlbE5g',
  },
  db_incline_press: {
    provider: 'youtube',
    videoId: '8iPEnn-ltC8',
    title: 'Dumbbell Incline Press Setup',
    channel: 'Form Guide',
    duration: '0:34',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=8iPEnn-ltC8',
  },
  bulgarian_split_squat: {
    provider: 'youtube',
    videoId: '2C-uNgKwPLE',
    title: 'Bulgarian Split Squat Alignment',
    channel: 'Form Guide',
    duration: '0:36',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=2C-uNgKwPLE',
  },
  tempo_pushups: {
    provider: 'youtube',
    videoId: 'IODxDxX7oi4',
    title: 'Strict Tempo Push-Up Form',
    channel: 'Form Guide',
    duration: '0:32',
    embedAllowed: true,
    externalUrl: 'https://www.youtube.com/watch?v=IODxDxX7oi4',
  },
};

export function getCuratedVideoRef(exerciseId: string): ExerciseVideoReference | undefined {
  return CURATED_EXERCISE_VIDEOS[exerciseId];
}

export function buildYouTubeNoCookieEmbedUrl(videoId: string): string {
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0&modestbranding=1&autoplay=0`;
}
