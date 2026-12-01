import type { IndexedDbName } from './storage-name';

// IndexedDB rather than Cache Storage: the app is often served over plain HTTP on a LAN,
// where `caches` and service workers are unavailable but IndexedDB still works.
const STORE_NAME = 'entry';

export interface KeyValueStore<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  entries(): Promise<Array<[string, T]>>;
  /** Deletes `key` only if its current value still satisfies `isStale`, atomically. */
  deleteWhen(key: string, isStale: (value: T) => boolean): Promise<void>;
}

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completion(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** One database per store keeps each feature's schema independent of the others. */
export function createKeyValueStore<T>(databaseName: IndexedDbName): KeyValueStore<T> {
  let opening: Promise<IDBDatabase> | undefined;
  const openDatabase = () => {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        opening = undefined;
        reject(request.error);
      };
    });
    return opening;
  };

  const withStore = async <R>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<R>): Promise<R> => {
    const transaction = (await openDatabase()).transaction(STORE_NAME, mode);
    const [value] = await Promise.all([run(transaction.objectStore(STORE_NAME)), completion(transaction)]);
    return value;
  };

  return {
    get: key => withStore('readonly', store => settle(store.get(key) as IDBRequest<T | undefined>)),
    set: (key, value) => withStore('readwrite', async store => void (await settle(store.put(value, key)))),
    delete: key => withStore('readwrite', async store => void (await settle(store.delete(key)))),
    entries: () => withStore('readonly', async store => {
      const [keys, values] = await Promise.all([settle(store.getAllKeys()), settle(store.getAll() as IDBRequest<T[]>)]);
      return keys.map((key, index) => [String(key), values[index]] as [string, T]);
    }),
    deleteWhen: (key, isStale) => withStore('readwrite', async store => {
      const current = await settle(store.get(key) as IDBRequest<T | undefined>);
      if (current !== undefined && isStale(current)) await settle(store.delete(key));
    }),
  };
}
