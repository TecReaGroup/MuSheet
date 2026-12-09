import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { createKeyValueStore } from '../storage/key-value-store';
import { INDEXED_DB_NAME } from '../storage/storage-name';

// As close to the 30-day login lifetime as a timer allows: this is also the queries' gcTime, a setTimeout delay,
// and past 2^31-1 ms (~24.8 days) timers fire at once, which dropped every unused query from the offline cache.
export const QUERY_CACHE_MAX_AGE_MS = 24 * 24 * 60 * 60 * 1000;
const PERSIST_THROTTLE_MS = 1000;

const queryCacheStore = createKeyValueStore<string>(INDEXED_DB_NAME.queryCache);

export const QUERY_PERSIST_OPTIONS: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({
    storage: {
      getItem: key => queryCacheStore.get(key),
      setItem: (key, value) => queryCacheStore.set(key, value),
      removeItem: key => queryCacheStore.delete(key),
    },
    throttleTime: PERSIST_THROTTLE_MS,
  }),
  maxAge: QUERY_CACHE_MAX_AGE_MS,
  // Response shapes may change between releases; a new version starts from an empty cache.
  buster: __APP_VERSION__,
};
