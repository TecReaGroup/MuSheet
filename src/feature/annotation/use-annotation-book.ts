import { isWithinPageLimits, type AnnotationBook, type Stroke } from '@contract/api';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { toast } from 'sonner';
import { requestJson } from '@/shared/api/http-client';
import { queryClient } from '@/shared/api/query-client';
import { defineText, readText } from '@/shared/i18n/text';
import { pendingPagesOf, recordPageEdit, syncAnnotations, type PendingPage } from './annotation-outbox';

const NO_STROKES: Stroke[] = [];

const BOOK_TEXT = defineText({
  'zh-CN': { pageFull: '本页标注已满，请先擦除一些' },
  en: { pageFull: 'This page is full of annotations. Erase some first' },
});

interface PageHistory {
  past: Stroke[][];
  future: Stroke[][];
}

interface BookState {
  loaded: boolean;
  pages: Record<number, Stroke[]>;
  history: Record<number, PageHistory>;
}

type PageEdit =
  | { type: 'append'; page: number; stroke: Stroke }
  | { type: 'remove'; page: number; index: number }
  | { type: 'clear'; page: number }
  | { type: 'undo'; page: number }
  | { type: 'redo'; page: number };

type BookAction = { type: 'load'; pages: Record<number, Stroke[]> } | PageEdit;

const EMPTY_HISTORY: PageHistory = { past: [], future: [] };

function withPageStrokes(state: BookState, page: number, strokes: Stroke[], history: PageHistory): BookState {
  return { ...state, pages: { ...state.pages, [page]: strokes }, history: { ...state.history, [page]: history } };
}

function reduceBook(state: BookState, action: BookAction): BookState {
  // The cached book loads first and the fresh one follows; once the user draws, a refetch must not overwrite their strokes.
  if (action.type === 'load') {
    const hasLocalEdits = Object.keys(state.history).length > 0;
    return hasLocalEdits ? state : { loaded: true, pages: action.pages, history: {} };
  }
  const current = state.pages[action.page] ?? NO_STROKES;
  const history = state.history[action.page] ?? EMPTY_HISTORY;
  const recorded = (next: Stroke[]) => withPageStrokes(state, action.page, next, { past: [...history.past, current], future: [] });

  switch (action.type) {
    case 'append':
      return recorded([...current, action.stroke]);
    case 'remove':
      return recorded(current.filter((_, index) => index !== action.index));
    case 'clear':
      return current.length === 0 ? state : recorded([]);
    case 'undo': {
      const previous = history.past.at(-1);
      if (!previous) return state;
      return withPageStrokes(state, action.page, previous, { past: history.past.slice(0, -1), future: [current, ...history.future] });
    }
    case 'redo': {
      const [next, ...future] = history.future;
      if (!next) return state;
      return withPageStrokes(state, action.page, next, { past: [...history.past, current], future });
    }
  }
}

function annotationBookKey(partId: string) {
  return ['part', 'annotation', partId] as const;
}

/** Same rule as the server: per page, the newest edit wins, so unsynced local edits show over older server state. */
function mergePendingPages(book: AnnotationBook, pending: PendingPage[]): Record<number, Stroke[]> {
  const pages: Record<number, Stroke[]> = {};
  const editedAtOf: Record<number, number> = {};
  for (const [page, view] of Object.entries(book.pages)) {
    pages[Number(page)] = view.strokes;
    editedAtOf[Number(page)] = Date.parse(view.editedAt);
  }
  for (const entry of pending) {
    if (Date.parse(entry.editedAt) > (editedAtOf[entry.page] ?? 0)) pages[entry.page] = entry.strokes;
  }
  return pages;
}

/**
 * Per-part annotation state with page-scoped undo/redo. Every edit is queued in the local
 * outbox at once and synced in the background, so annotating works offline.
 * Mount one instance per part (key the owner by part id).
 */
export function useAnnotationBook(partId: string) {
  const [state, dispatch] = useReducer(reduceBook, { loaded: false, pages: {}, history: {} });
  const editedPages = useRef(new Set<number>());

  // Persisted with the query cache, so a part opened before stays readable offline.
  const { data, isError } = useQuery({
    queryKey: annotationBookKey(partId),
    queryFn: () => requestJson<AnnotationBook>('GET', `/api/part/${partId}/annotation`),
    staleTime: 0,
  });

  useEffect(() => {
    if (!data) return;
    let isCurrent = true;
    void pendingPagesOf(partId).then(pending => isCurrent && dispatch({ type: 'load', pages: mergePendingPages(data, pending) }));
    return () => { isCurrent = false; };
  }, [data, partId]);

  useEffect(() => {
    for (const page of editedPages.current) {
      const editedPage = { partId, page, strokes: state.pages[page] ?? NO_STROKES, editedAt: new Date().toISOString() };
      // Keeps the persisted book current, so after the outbox drains an offline reopen still shows this edit.
      queryClient.setQueryData<AnnotationBook>(annotationBookKey(partId), book => book && {
        pages: { ...book.pages, [page]: { strokes: editedPage.strokes, editedAt: editedPage.editedAt } },
      });
      void recordPageEdit(editedPage);
    }
    editedPages.current.clear();
  }, [partId, state.pages]);

  useEffect(() => () => void syncAnnotations(), []);

  const edit = useCallback((action: PageEdit) => {
    editedPages.current.add(action.page);
    dispatch(action);
  }, []);

  // A page the server would refuse could never sync, so the stroke is turned down here, while the user can still react.
  const addStroke = (page: number, stroke: Stroke) => {
    const isKept = isWithinPageLimits([...(state.pages[page] ?? NO_STROKES), stroke]);
    if (isKept) edit({ type: 'append', page, stroke });
    else toast.error(readText(BOOK_TEXT).pageFull);
    return isKept;
  };

  return {
    isLoaded: state.loaded,
    /** Loaded, or failed for good; the page can be shown either way. */
    isSettled: state.loaded || isError,
    strokesOf: (page: number) => state.pages[page] ?? NO_STROKES,
    canUndo: (page: number) => (state.history[page]?.past.length ?? 0) > 0,
    canRedo: (page: number) => (state.history[page]?.future.length ?? 0) > 0,
    /** False when the page is full and the stroke was dropped. */
    addStroke,
    removeStroke: (page: number, index: number) => edit({ type: 'remove', page, index }),
    clearPage: (page: number) => edit({ type: 'clear', page }),
    undo: (page: number) => edit({ type: 'undo', page }),
    redo: (page: number) => edit({ type: 'redo', page }),
  };
}

export type AnnotationBookHandle = ReturnType<typeof useAnnotationBook>;
