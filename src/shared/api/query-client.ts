import type { ListQuery } from '@contract/api';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { log, serializeError } from '../lib/logger';
import { ApiError, describeError } from './http-client';
import { QUERY_CACHE_MAX_AGE_MS } from './query-persister';

const STALE_TIME_MS = 5 * 60_000;

// Every entity's query keys start with one of these roots; any library mutation can
// affect the others (e.g. deleting a score changes setlist counts), so they refresh together.
export const LIBRARY_QUERY_ROOTS = ['score', 'setlist', 'part'] as const;
export const SESSION_QUERY_KEY = ['session'] as const;

// Any 401 means the cookie expired or was revoked; clearing the session lets the route guard send the user to login.
function dropSessionWhenUnauthorized(error: unknown) {
  if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(SESSION_QUERY_KEY, null);
}

function logFailure(kind: string, error: unknown) {
  const isExpected = error instanceof ApiError && error.status > 0 && error.status < 500;
  log(isExpected ? 'warn' : 'error', 'API', `${kind} failed`, serializeError(error));
}

export const queryClient: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE_TIME_MS,
      // Queries dropped from memory also drop from the persisted cache, so they must live as long as it does.
      gcTime: QUERY_CACHE_MAX_AGE_MS,
      // navigator.onLine is unreliable on a LAN (online but the server is down): always try, then fall back to cached data.
      networkMode: 'offlineFirst',
      retry: (failureCount, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 2,
      refetchOnWindowFocus: false,
    },
    // Library edits are not queued offline; failing at once beats a dialog stuck on a paused mutation.
    mutations: { networkMode: 'always' },
  },
  queryCache: new QueryCache({
    onError: error => {
      logFailure('Query', error);
      dropSessionWhenUnauthorized(error);
    },
  }),
  mutationCache: new MutationCache({
    onError: error => {
      logFailure('Mutation', error);
      dropSessionWhenUnauthorized(error);
      toast.error(describeError(error));
    },
    onSettled: () => invalidateLibrary(),
  }),
});

/**
 * After a visit, refetches the lists ranked by last opened, including ones not on screen (the visit happens in the viewer,
 * outside every list), so going back shows the new order at once instead of the old one reshuffling.
 * Other orderings are untouched: a visit cannot change them.
 */
export function refreshOpenedOrderLists(listKey: readonly unknown[]) {
  return queryClient.invalidateQueries({
    queryKey: listKey,
    predicate: query => (query.queryKey[2] as ListQuery).sort === 'opened',
    refetchType: 'all',
  });
}

export function invalidateLibrary() {
  return Promise.all(LIBRARY_QUERY_ROOTS.map(root => queryClient.invalidateQueries({ queryKey: [root] })));
}
