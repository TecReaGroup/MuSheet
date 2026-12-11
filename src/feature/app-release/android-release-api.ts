import type { AndroidReleaseView } from '@contract/api';
import { useQuery } from '@tanstack/react-query';
import { requestJson } from '@/shared/api/http-client';

/** Always refetched on open: the server checks GitHub for a newer stable build on every request. */
export function useAndroidRelease() {
  return useQuery({
    queryKey: ['app-release', 'android'],
    queryFn: () => requestJson<AndroidReleaseView>('GET', '/api/app-release/android'),
    staleTime: 0,
  });
}
