import { lazy, Suspense, type ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { WorkoutView } from '@/views/WorkoutView';

function lazyWithRetry<T extends ComponentType<Record<string, never>>>(
  factory: () => Promise<{ default: T }>,
) {
  return lazy(() =>
    factory().catch(() => {
      const key = 'ww_chunk_reload';
      const lastReload = sessionStorage.getItem(key);
      const now = Date.now();
      if (!lastReload || now - Number(lastReload) > 30000) {
        sessionStorage.setItem(key, String(now));
        window.location.reload();
      }
      return new Promise<{ default: T }>(() => {});
    }),
  );
}

const RecoveryView = lazyWithRetry(() =>
  import('@/views/RecoveryView').then((m) => ({ default: m.RecoveryView })),
);
const HistoryView = lazyWithRetry(() =>
  import('@/views/HistoryView').then((m) => ({ default: m.HistoryView })),
);
const PlanView = lazyWithRetry(() =>
  import('@/views/PlanView').then((m) => ({ default: m.PlanView })),
);

function ViewFallback() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-8">
      <div className="h-44 rounded-[24px] bg-surface animate-pulse border border-white/[0.05]" />
    </div>
  );
}

export function AppRoutes() {
  return (
    <Suspense fallback={<ViewFallback />}>
      <Routes>
        <Route path="/" element={<WorkoutView />} />
        <Route path="/recovery" element={<RecoveryView />} />
        <Route path="/history" element={<HistoryView />} />
        <Route path="/plan" element={<PlanView />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
