import type { ListQuery, SetlistCreateRequest, SetlistDetail, SetlistSummary, SetlistUpdateRequest, Space } from '@contract/api';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { requestJson, toSearchParams } from '@/shared/api/http-client';
import { invalidateLibrary, queryClient, refreshOpenedOrderLists } from '@/shared/api/query-client';

export const setlistKey = {
  list: (query: ListQuery) => ['setlist', 'list', query] as const,
  lists: ['setlist', 'list'] as const,
  detail: (setlistId: string) => ['setlist', 'detail', setlistId] as const,
};

export function useSetlistList(query: ListQuery) {
  return useQuery({
    queryKey: setlistKey.list(query),
    // A new search or sort keeps showing the last list until its own arrives, instead of dropping back to a skeleton.
    placeholderData: keepPreviousData,
    queryFn: () => requestJson<SetlistSummary[]>('GET', `/api/setlist?${toSearchParams({ ...query })}`),
  });
}

function setlistDetailQuery(setlistId: string) {
  return {
    queryKey: setlistKey.detail(setlistId),
    queryFn: () => requestJson<SetlistDetail>('GET', `/api/setlist/${setlistId}`),
  };
}

export function useSetlistDetail(setlistId: string | undefined) {
  return useQuery({ ...setlistDetailQuery(setlistId ?? ''), enabled: Boolean(setlistId) });
}

/** Cached detail when there is one (works offline), else fetched; the viewer then reads the same cache entry. */
export function loadSetlistDetail(setlistId: string) {
  return queryClient.ensureQueryData(setlistDetailQuery(setlistId));
}

export function useCreateSetlist() {
  return useMutation({
    mutationFn: (request: SetlistCreateRequest) => requestJson<SetlistSummary>('POST', '/api/setlist', request),
  });
}

export function useUpdateSetlist(setlistId: string) {
  return useMutation({
    mutationFn: (patch: SetlistUpdateRequest) => requestJson<SetlistSummary>('PATCH', `/api/setlist/${setlistId}`, patch),
  });
}

export function useAppendToSetlist() {
  return useMutation({
    mutationFn: ({ setlistId, scoreId }: { setlistId: string; scoreId: string }) =>
      requestJson<void>('POST', `/api/setlist/${setlistId}/item`, { scoreId }),
  });
}

export function replaceSetlistItems(setlistId: string, scoreIds: string[]) {
  return requestJson<void>('PUT', `/api/setlist/${setlistId}/item`, { scoreIds });
}

export function removeSetlistItem(setlistId: string, scoreId: string) {
  return requestJson<void>('DELETE', `/api/setlist/${setlistId}/item/${scoreId}`);
}

export function deleteSetlist(setlistId: string) {
  return requestJson<void>('DELETE', `/api/setlist/${setlistId}`);
}

/** Records the visit for "recently opened" ordering and refreshes the lists that sort by it. */
export async function markSetlistOpened(setlistId: string) {
  await requestJson<void>('POST', `/api/setlist/${setlistId}/open`);
  await refreshOpenedOrderLists(setlistKey.lists);
}

/** Copies setlists (and their scores) from the other library into `to`, then refreshes every list that could show them. */
export async function copySetlists(to: Space, setlistIds: string[]) {
  const copies = await requestJson<SetlistSummary[]>('POST', '/api/setlist/copy', { to, setlistIds });
  await invalidateLibrary();
  return copies;
}
