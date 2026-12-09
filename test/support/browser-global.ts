// The few browser globals that frontend modules touch at import time or in plain logic.
// Import this first in every web test, before any module from src/.

class MemoryStorage implements Storage {
  private readonly entries = new Map<string, string>();
  get length() { return this.entries.size; }
  clear() { this.entries.clear(); }
  getItem(key: string) { return this.entries.get(key) ?? null; }
  key(index: number) { return [...this.entries.keys()][index] ?? null; }
  removeItem(key: string) { this.entries.delete(key); }
  setItem(key: string, value: string) { this.entries.set(key, String(value)); }
}

const globals = globalThis as Record<string, unknown>;
globals.window ??= globalThis;
globals.localStorage = new MemoryStorage();
globals.devicePixelRatio = 1;
globals.__APP_VERSION__ = 'test';

export function setDevicePixelRatio(ratio: number) {
  globals.devicePixelRatio = ratio;
}
