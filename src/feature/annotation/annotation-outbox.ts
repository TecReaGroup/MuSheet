import type { SessionView, Stroke } from '@contract/api';
import { toast } from 'sonner';
import { ApiError, requestJson } from '@/shared/api/http-client';
import { queryClient, SESSION_QUERY_KEY } from '@/shared/api/query-client';
import { defineText, readText } from '@/shared/i18n/text';
import { log, serializeError } from '@/shared/lib/logger';
import { createKeyValueStore } from '@/shared/storage/key-value-store';
import { INDEXED_DB_NAME } from '@/shared/storage/storage-name';

const SYNC_DELAY_MS = 800;
const RETRY_DELAY_MS = 30_000;

const OUTBOX_TEXT = defineText({
  'zh-CN': { saveFailed: '标注保存失败' },
  en: { saveFailed: 'Failed to save annotations' },
});

export interface EditedPage {
  partId: string;
  page: number;
  strokes: Stroke[];
  editedAt: string;
}

/** A page edit not yet accepted by the server. Each page holds only its newest edit. */
export interface PendingPage extends EditedPage {
  userId: string;
}

// Edits land here before any network call, so closing the tab or losing the connection never loses them.
const outboxStore = createKeyValueStore<PendingPage>(INDEXED_DB_NAME.annotationOutbox);

let syncTimer: number | undefined;
let runningSync: Promise<void> | undefined;
let hasQueuedSync = false;

function currentUserId() {
  return queryClient.getQueryData<SessionView | null>(SESSION_QUERY_KEY)?.id;
}

function outboxKey(userId: string, partId: string, page: number) {
  return `${userId}:${partId}:${page}`;
}

function scheduleSync(delayMs: number) {
  window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => void syncAnnotations(), delayMs);
}

// Auth and server failures heal on their own; anything else (part deleted, page out of range) never will.
function isRetryable(error: unknown) {
  return !(error instanceof ApiError) || error.status === 0 || error.status === 401 || error.status >= 500;
}

function putPage({ partId, page, strokes, editedAt }: EditedPage) {
  return requestJson<void>('PUT', `/api/part/${partId}/annotation/${page}`, { strokes, editedAt });
}

async function pushPending(key: string, pending: PendingPage) {
  const isSameEdit = (current: PendingPage) => current.editedAt === pending.editedAt;
  try {
    await putPage(pending);
  } catch (error) {
    if (isRetryable(error)) throw error;
    log('warn', 'Annotation', 'Dropped unsavable page edit', { page: pending.page, ...serializeError(error) });
    toast.error(readText(OUTBOX_TEXT).saveFailed);
  }
  // A newer edit made while this one was in flight stays queued.
  await outboxStore.deleteWhen(key, isSameEdit);
}

async function pushAllPending() {
  const userId = currentUserId();
  if (!userId) return;
  const pending = (await outboxStore.entries()).filter(([, entry]) => entry.userId === userId);
  // Every page gets its try: one that keeps failing must not hold back the pages queued after it.
  let firstFailure: unknown;
  let failedCount = 0;
  for (const [key, entry] of pending) {
    try {
      await pushPending(key, entry);
    } catch (error) {
      firstFailure ??= error;
      failedCount += 1;
    }
  }
  if (pending.length > failedCount) log('info', 'Annotation', 'Synced offline annotation edits', { pageCount: pending.length - failedCount });
  if (failedCount > 0) throw firstFailure;
}

/** Sends every queued edit of the current user; concurrent calls coalesce into one follow-up run. */
export function syncAnnotations(): Promise<void> {
  window.clearTimeout(syncTimer);
  if (runningSync) {
    hasQueuedSync = true;
    return runningSync;
  }
  runningSync = pushAllPending()
    .catch(error => {
      log('debug', 'Annotation', 'Annotation sync deferred', serializeError(error));
      scheduleSync(RETRY_DELAY_MS);
    })
    .finally(() => {
      runningSync = undefined;
      if (hasQueuedSync) {
        hasQueuedSync = false;
        void syncAnnotations();
      }
    });
  return runningSync;
}

/** Saves the page locally right away and syncs shortly after, batching rapid strokes into one request. */
export async function recordPageEdit(edit: EditedPage) {
  const userId = currentUserId();
  if (!userId) return;
  const pending: PendingPage = { userId, ...edit };
  try {
    await outboxStore.set(outboxKey(userId, edit.partId, edit.page), pending);
    scheduleSync(SYNC_DELAY_MS);
  } catch (error) {
    // Without local storage the edit can still go straight to the server.
    log('warn', 'Annotation', 'Queueing page edit failed', serializeError(error));
    putPage(pending).catch(saveError => {
      log('error', 'Annotation', 'Saving page failed', { page: edit.page, ...serializeError(saveError) });
      toast.error(readText(OUTBOX_TEXT).saveFailed);
    });
  }
}

export async function pendingPagesOf(partId: string): Promise<PendingPage[]> {
  const userId = currentUserId();
  try {
    return (await outboxStore.entries()).map(([, entry]) => entry).filter(entry => entry.userId === userId && entry.partId === partId);
  } catch (error) {
    log('warn', 'Annotation', 'Reading queued edits failed', serializeError(error));
    return [];
  }
}

/** Retries queued edits whenever the browser reports the connection is back. Returns the cleanup for an effect. */
export function startAnnotationSync() {
  const syncWhenOnline = () => void syncAnnotations();
  window.addEventListener('online', syncWhenOnline);
  return () => window.removeEventListener('online', syncWhenOnline);
}
