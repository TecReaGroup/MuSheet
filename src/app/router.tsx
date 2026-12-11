import { createBrowserRouter, Navigate } from 'react-router';
import { RequireSession } from '@/feature/auth/require-session';
import { DownloadPage } from '@/page/download/download-page';
import { HomePage } from '@/page/home/home-page';
import { LibraryPage } from '@/page/library/library-page';
import { LoginPage } from '@/page/login/login-page';
import { ScoreDetailPage } from '@/page/score-detail/score-detail-page';
import { SetlistDetailPage } from '@/page/setlist-detail/setlist-detail-page';
import { SETTING_ROUTE } from '@/page/setting/setting-layout';
import type { PageHandle } from '@/shared/ui/page-outlet';
import { AppShell, ScrollPageLayout } from './app-shell';
import { RootLayout } from './root-layout';

// Personal and team libraries are one page: tabs, search and sort stay put, only what differs fades (see LibraryPage).
const LIBRARY_HANDLE: PageHandle = { pageKey: 'library' };

export const router = createBrowserRouter([
  { path: 'login', element: <LoginPage /> },
  // Public: it is how people without an account get the Android app.
  { path: 'download', element: <DownloadPage /> },
  {
    element: <RequireSession />,
    children: [
      {
        element: <RootLayout />,
        children: [
          {
            element: <AppShell />,
            children: [
              {
                element: <ScrollPageLayout />,
                children: [
                  { path: 'score/:scoreId', element: <ScoreDetailPage /> },
                  { path: 'setlist/:setlistId', element: <SetlistDetailPage /> },
                ],
              },
              // Home sets its header on a full-bleed wash on touch layouts, so it lays out its own ScrollContent.
              { index: true, element: <HomePage /> },
              // Library pins its header and scrolls only the collection, so it lays out its own ScrollContent.
              { path: 'library', element: <LibraryPage space="personal" />, handle: LIBRARY_HANDLE },
              { path: 'team', element: <LibraryPage space="team" />, handle: LIBRARY_HANDLE },
            ],
          },
          SETTING_ROUTE,
          // Lazy: the reader carries pdf.js. The service worker precaches the chunk, so opening it never waits on the network.
          { path: 'view/:partId', lazy: () => import('@/page/viewer/viewer-page').then(module => ({ Component: module.ViewerPage })) },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);
