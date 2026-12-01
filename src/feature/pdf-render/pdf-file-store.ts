import { log, serializeError } from '@/shared/lib/logger';
import { createKeyValueStore } from '@/shared/storage/key-value-store';
import { INDEXED_DB_NAME } from '@/shared/storage/storage-name';

// Least recently opened PDFs are evicted beyond this size.
const MAX_CACHED_PDF_BYTES = 2 * 1024 * 1024 * 1024;

interface CachedPdfMeta {
  byteSize: number;
  openedAt: number;
}

// Metadata lives apart from the blobs so eviction can scan sizes without loading every file.
const pdfBlobStore = createKeyValueStore<Blob>(INDEXED_DB_NAME.pdfBlob);
const pdfMetaStore = createKeyValueStore<CachedPdfMeta>(INDEXED_DB_NAME.pdfMeta);

/** PDFs are content-addressed, so a cached copy never goes stale. Resolves undefined when not cached or storage fails. */
export async function readCachedPdf(sha256: string): Promise<Uint8Array | undefined> {
  try {
    const [blob, meta] = await Promise.all([pdfBlobStore.get(sha256), pdfMetaStore.get(sha256)]);
    if (!blob || !meta) return undefined;
    void pdfMetaStore.set(sha256, { ...meta, openedAt: Date.now() });
    return new Uint8Array(await blob.arrayBuffer());
  } catch (error) {
    log('warn', 'PdfCache', 'Reading cached PDF failed', { sha256: sha256.slice(0, 12), ...serializeError(error) });
    return undefined;
  }
}

async function evictLeastRecentlyOpened() {
  const entries = (await pdfMetaStore.entries()).sort(([, left], [, right]) => right.openedAt - left.openedAt);
  let keptBytes = 0;
  for (const [sha256, meta] of entries) {
    keptBytes += meta.byteSize;
    if (keptBytes <= MAX_CACHED_PDF_BYTES) continue;
    await Promise.all([pdfMetaStore.delete(sha256), pdfBlobStore.delete(sha256)]);
    log('info', 'PdfCache', 'Evicted cached PDF', { sha256: sha256.slice(0, 12), byteSize: meta.byteSize });
  }
}

export async function cachePdf(sha256: string, bytes: Uint8Array) {
  try {
    // The blob is written before its metadata, so a meta entry always has a readable file.
    await pdfBlobStore.set(sha256, new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }));
    await pdfMetaStore.set(sha256, { byteSize: bytes.byteLength, openedAt: Date.now() });
    // Asks the browser not to clear offline scores under storage pressure; unavailable over plain HTTP.
    void navigator.storage?.persist?.();
    await evictLeastRecentlyOpened();
    log('info', 'PdfCache', 'Cached PDF for offline reading', { sha256: sha256.slice(0, 12), byteSize: bytes.byteLength });
  } catch (error) {
    log('warn', 'PdfCache', 'Caching PDF failed', { sha256: sha256.slice(0, 12), ...serializeError(error) });
  }
}
