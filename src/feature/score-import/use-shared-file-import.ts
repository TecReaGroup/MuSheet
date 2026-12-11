import { Capacitor } from '@capacitor/core';
import { useEffect } from 'react';
import { readActiveSpace } from '@/entity/space/active-space';
import { log, serializeError } from '@/shared/lib/logger';
import { SERVICE_WORKER_CACHE } from '@/shared/storage/storage-name';
import { useImportDialogStore } from './import-dialog-store';
import { watchNativeSharedFiles } from './native-shared-file';
import { isImportableFile } from './prepare-pdf';

const SHARED_FILE_CACHE = SERVICE_WORKER_CACHE.sharedFile;

/** Each key is `/shared-file/<index>/<encoded name>`, as written by service-worker.js. */
function fileNameFromKey(request: Request) {
  const encodedName = new URL(request.url).pathname.split('/').pop() ?? '';
  return decodeURIComponent(encodedName);
}

/** Reads and clears what the service worker parked from a share, so each share opens the dialog once. */
async function takeSharedFiles(): Promise<File[]> {
  if (!(await caches.has(SHARED_FILE_CACHE))) return [];
  const cache = await caches.open(SHARED_FILE_CACHE);
  const keys = await cache.keys();
  const files = await Promise.all(keys.map(async key => {
    const blob = await (await cache.match(key))!.blob();
    return new File([blob], fileNameFromKey(key), { type: blob.type });
  }));
  await caches.delete(SHARED_FILE_CACHE);
  return files;
}

/** Opens the import dialog with files another app shared to MuSheet through the system share sheet. */
export function useSharedFileImport() {
  const openImport = useImportDialogStore(state => state.open);

  useEffect(() => {
    const importSharedFiles = (files: File[]) => {
      if (files.length === 0) return;
      const importable = files.filter(isImportableFile);
      log('info', 'Import', 'Received shared files', { received: files.length, importable: importable.length });
      if (importable.length > 0) openImport(readActiveSpace(), importable);
    };
    const reportFailure = (error: unknown) => log('warn', 'Import', 'Reading shared files failed', serializeError(error));

    // The Android app receives shares natively; the web share_target is only for the installed PWA.
    if (Capacitor.isNativePlatform()) return watchNativeSharedFiles(importSharedFiles, reportFailure);
    // Cache Storage exists only in secure contexts, the same ones where the service worker can run.
    if (!('caches' in window)) return;
    takeSharedFiles().then(importSharedFiles, reportFailure);
  }, [openImport]);
}
