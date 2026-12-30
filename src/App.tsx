import { useEffect } from 'react';
import { HashRouter } from 'react-router-dom';
import { AppRoutes } from '@/components/AppRoutes';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PlateCalcModal } from '@/components/modals/PlateCalcModal';
import { RestTimerController, RestTimerModal } from '@/components/modals/RestTimerModal';
import { TopNavigation } from '@/components/TopNavigation';
import { Toast } from '@/components/ui/Toast';
import { useAuthStore } from '@/stores/authStore';
import { useWorkoutStore } from '@/stores/useWorkoutStore';

function AuthSyncBootstrap() {
  const initializeAuth = useAuthStore((s) => s.initializeAuth);
  const connectCloudAccount = useWorkoutStore((s) => s.connectCloudAccount);
  const disconnectCloudAccount = useWorkoutStore((s) => s.disconnectCloudAccount);

  useEffect(() => {
    const unsub = initializeAuth({
      onSignedIn: (user) => connectCloudAccount(user.uid),
      onSignedOut: () => disconnectCloudAccount(),
    });
    const handleOnline = () => {
      void useWorkoutStore.getState().flushPendingCustomEquipmentPhotos();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
      unsub();
    };
  }, [initializeAuth, connectCloudAccount, disconnectCloudAccount]);

  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <HashRouter>
        <div className="min-h-[100dvh] bg-canvas text-white flex flex-col overflow-x-clip">
          <AuthSyncBootstrap />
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
            className="fixed top-0 left-0 opacity-0 pointer-events-none -z-50"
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
