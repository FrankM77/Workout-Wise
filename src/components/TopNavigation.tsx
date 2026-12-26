import { SlidersHorizontal } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { SyncStatusBadge } from '@/components/ui/SyncStatusBadge';
import type { MainTab } from '@/models/types';
import { triggerHaptic } from '@/utils/haptics';

const TABS: Array<{ id: MainTab; label: string; path: string }> = [
  { id: 'workout', label: 'Workout', path: '/' },
  { id: 'recovery', label: 'Recovery', path: '/recovery' },
  { id: 'history', label: 'History', path: '/history' },
];

export function TopNavigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const isPlanView = location.pathname === '/plan';

  const activeTab: MainTab =
    location.pathname === '/recovery'
      ? 'recovery'
      : location.pathname === '/history'
        ? 'history'
        : 'workout';

  const handleTabClick = (path: string) => {
    triggerHaptic('light');
    navigate(path);
  };

  return (
    <header className="sticky top-0 z-30 bg-canvas/95 backdrop-blur-md border-b border-white/[0.04] pt-safe-or-4">
      <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 pb-3.5">
        {/* Top Brand + Plan/Done Row */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => handleTabClick('/')}
            className="rounded-lg py-1 text-left"
            aria-label="Workout Wise Home"
          >
            <BrandLogo />
          </button>

          {/* Desktop inline segmented nav */}
          {!isPlanView && (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center rounded-full bg-surface p-1 border border-white/[0.06]"
            >
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleTabClick(tab.path)}
                    className={`min-w-[104px] rounded-full px-5 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-coral text-white shadow-sm'
                        : 'text-lavender hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Plan / Done right action + Sync badge */}
          <div className="flex items-center gap-2">
            {!isPlanView && <SyncStatusBadge onClick={() => handleTabClick('/plan')} />}
            {isPlanView ? (
              <button
                type="button"
                onClick={() => handleTabClick('/')}
                className="min-h-[40px] rounded-full bg-coral-muted border border-coral/30 px-5 py-2 text-sm font-semibold text-coral hover:bg-coral/25 active:scale-95 transition"
              >
                Done
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleTabClick('/plan')}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-surface border border-white/[0.08] px-3.5 py-2 text-[13px] font-medium text-lavender-bright hover:border-white/20 hover:text-white active:scale-95 transition"
                aria-label="Open training plan and equipment settings"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-sun" aria-hidden="true" />
                <span>Plan</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Segmented Pill Bar */}
        {!isPlanView && (
          <nav
            aria-label="Primary navigation"
            className="mt-3.5 grid grid-cols-3 rounded-full bg-surface p-1 border border-white/[0.06] md:hidden"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleTabClick(tab.path)}
                  className={`min-h-[42px] rounded-full px-3 py-2 text-[14px] font-medium transition ${
                    isActive
                      ? 'bg-coral text-white shadow-sm'
                      : 'text-lavender hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        )}
      </div>
    </header>
  );
}
