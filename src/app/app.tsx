import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import { RouterProvider } from 'react-router';
import { Toaster } from 'sonner';
import { startAnnotationSync, syncAnnotations } from '@/feature/annotation/annotation-outbox';
import { OrientationGuard } from '@/feature/orientation-lock/orientation-guard';
import { useApplyTheme } from '@/feature/preference/use-apply-theme';
import { queryClient } from '@/shared/api/query-client';
import { QUERY_PERSIST_OPTIONS } from '@/shared/api/query-persister';
import { useApplyLocale } from '@/shared/i18n/use-apply-locale';
import { router } from './router';

const TOAST_DURATION_MS = 2500;

export function App() {
  useApplyTheme();
  useApplyLocale();
  useEffect(startAnnotationSync, []);
  // The Android launch splash waits for the first render, so it hands over to a painted page instead of a blank one.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) void SplashScreen.hide();
  }, []);
  // Syncing waits for the restored session, since the outbox only sends the current user's edits.
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={QUERY_PERSIST_OPTIONS} onSuccess={syncAnnotations}>
      <RouterProvider router={router} />
      <OrientationGuard />
      <Toaster
        position="bottom-center"
        offset={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }}
        mobileOffset={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))', left: 16, right: 16 }}
        toastOptions={{ duration: TOAST_DURATION_MS, className: 'rounded-tag! border-0! bg-inverse! text-on-inverse! text-subhead! shadow-float! [&_[data-button]]:bg-on-inverse/15! [&_[data-button]]:text-on-inverse!' }}
      />
    </PersistQueryClientProvider>
  );
}
