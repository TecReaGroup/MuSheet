import { log } from '../lib/logger';
import type { LocalStorageKey } from './storage-name';

/** localStorage can throw (private mode, quota, disabled storage); callers just get the fallback. */
export function readStored<T>(key: LocalStorageKey, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function writeStored(key: LocalStorageKey, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    log('warn', 'Storage', 'Cannot write local storage', { key, message: String(error) });
  }
}
