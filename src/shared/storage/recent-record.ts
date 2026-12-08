import { readStored, writeStored } from './local-storage';
import type { LocalStorageKey } from './storage-name';

/** A per-id map in local storage that keeps only the `capacity` most recently written ids. */
export function createRecentRecord<T>(key: LocalStorageKey, capacity: number) {
  const readAll = () => readStored<Record<string, T>>(key, {});
  return {
    read: (id: string): T | undefined => readAll()[id],
    write: (id: string, value: T) => {
      const record = readAll();
      // Re-inserting moves the id to the end, so trimming from the front drops the least recent.
      delete record[id];
      record[id] = value;
      writeStored(key, Object.fromEntries(Object.entries(record).slice(-capacity)));
    },
  };
}
