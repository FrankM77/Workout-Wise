import { HashRouter } from 'react-router-dom';
import { AppRoutes } from '@/components/AppRoutes';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PlateCalcModal } from '@/components/modals/PlateCalcModal';
import { RestTimerController, RestTimerModal } from '@/components/modals/RestTimerModal';
import { TopNavigation } from '@/components/TopNavigation';
import { Toast } from '@/components/ui/Toast';

export default function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <div className="min-h-[100dvh] bg-canvas text-white flex flex-col">
          <TopNavigation />
          <main className="flex-1">
            <AppRoutes />
          </main>

          {/* Global Utilities */}
          <RestTimerController />
          <RestTimerModal />
          <PlateCalcModal />
          <Toast />

          {/* Hidden iOS 18+ Haptic Feedback Switch Trigger */}
          <label
            id="ios-haptic-trigger"
            htmlFor="ios-haptic-checkbox"
            aria-hidden="true"
            className="fixed opacity-0 pointer-events-none -z-50"
          >
            <input
              type="checkbox"
              id="ios-haptic-checkbox"
              // @ts-expect-error Safari-specific switch attribute for native haptics
              switch="true"
              tabIndex={-1}
              readOnly
            />
          </label>
        </div>
      </HashRouter>
    </ErrorBoundary>
  );
}
