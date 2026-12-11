import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useDebouncedValue } from './use-debounced-value';

const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_PARAM = 'q';

/**
 * Search box state: `query` follows every keystroke; `settledQuery` is trimmed and waits for typing to pause, so it is what drives requests.
 * The settled query is mirrored into `?q=` so going back from an opened item restores the search.
 */
export function useSearchQuery() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get(SEARCH_PARAM) ?? '';
  // NOTE: Keystrokes stay in local state; driving the input from the URL lags behind router transitions and breaks IME composition.
  const [query, setQuery] = useState(urlQuery);
  const settledQuery = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);

  // NOTE: Keyed on the settled query only. While the page fades out after opening an item it still renders against the
  // next route's location, so reacting to the URL there would rewrite the destination entry.
  useEffect(() => {
    if (settledQuery === urlQuery) return;
    setSearchParams(params => {
      const next = new URLSearchParams(params);
      if (settledQuery) next.set(SEARCH_PARAM, settledQuery);
      else next.delete(SEARCH_PARAM);
      return next;
    }, { replace: true });
  }, [settledQuery]);

  return { query, setQuery, settledQuery };
}
