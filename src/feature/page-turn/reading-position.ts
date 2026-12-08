import { createRecentRecord } from '@/shared/storage/recent-record';
import { LOCAL_STORAGE_KEY } from '@/shared/storage/storage-name';

const MAX_REMEMBERED_PARTS = 300;

const readingPosition = createRecentRecord<number>(LOCAL_STORAGE_KEY.readingPosition, MAX_REMEMBERED_PARTS);

export function readSavedPage(partId: string): number | undefined {
  return readingPosition.read(partId);
}

export function saveReadingPosition(partId: string, page: number) {
  readingPosition.write(partId, page);
}
