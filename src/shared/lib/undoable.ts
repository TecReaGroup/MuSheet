import { toast } from 'sonner';
import { describeError } from '../api/http-client';
import { queryClient } from '../api/query-client';
import { COMMON_TEXT } from '../i18n/common-text';
import { readText } from '../i18n/text';
import { log, serializeError } from './logger';

const UNDO_WINDOW_MS = 2500;

interface UndoableAction {
  message: string;
  /** Hides the target in the query cache. Re-run after every fetch while pending, so it must edit current data. */
  hide: () => void;
  /** The server call, sent once the undo window closes without an undo. */
  commit: () => Promise<unknown>;
  /** Re-fetches the affected queries after a commit, failure or undo. */
  refresh: () => Promise<unknown>;
}

const pendingHides = new Set<() => void>();

// A refetch landing inside an undo window (another delete's refresh, any mutation) would bring the
// target back and invite a second delete that 404s; re-hiding on every fetched result prevents that.
// Manual cache writes are skipped: they are our own hides and re-running on them would loop.
queryClient.getQueryCache().subscribe(event => {
  if (event.type !== 'updated' || event.action.type !== 'success' || event.action.manual) return;
  for (const hide of pendingHides) hide();
});

/**
 * Destructive actions apply instantly and offer a brief "Undo" as a safety net after any confirmation.
 * If the page is closed inside the window the action is simply never committed — the safe direction.
 */
export function runUndoable({ message, hide, commit, refresh }: UndoableAction) {
  const settle = () => {
    pendingHides.delete(hide);
    void refresh();
  };
  pendingHides.add(hide);
  hide();
  const timer = window.setTimeout(() => {
    commit()
      .catch(error => {
        log('error', 'Undoable', 'Deferred commit failed', serializeError(error));
        toast.error(describeError(error));
      })
      .finally(settle);
  }, UNDO_WINDOW_MS);
  toast(message, {
    duration: UNDO_WINDOW_MS,
    action: {
      label: readText(COMMON_TEXT).undo,
      onClick: () => {
        window.clearTimeout(timer);
        settle();
      },
    },
  });
}
