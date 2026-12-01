import { readStored, writeStored } from '@/shared/storage/local-storage';
import { LOCAL_STORAGE_KEY } from '@/shared/storage/storage-name';

const MAX_REMEMBERED_PARTS = 300;

export function readSavedPage(partId: string): number | undefined {
  return readStored<Record<string, number>>(LOCAL_STORAGE_KEY.readingPosition, {})[partId];
}

export function saveReadingPosition(partId: string, page: number) {
  const positions = readStored<Record<string, number>>(LOCAL_STORAGE_KEY.readingPosition, {});
  delete positions[partId];
  positions[partId] = page;
  const entries = Object.entries(positions);
  writeStored(LOCAL_STORAGE_KEY.readingPosition, Object.fromEntries(entries.slice(-MAX_REMEMBERED_PARTS)));
}
