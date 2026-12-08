import { useState } from 'react';

/**
 * A selection that answers the tap at once, then follows `committed` whenever it changes.
 * Callers often commit in a transition (router navigation and search params do), which on a slow device
 * would hold a sliding highlight still until the whole next page has rendered.
 */
export function useInstantSelection<T>(committed: T) {
  const [selection, setSelection] = useState(committed);
  const [adopted, setAdopted] = useState(committed);
  if (committed !== adopted) {
    setAdopted(committed);
    setSelection(committed);
  }
  return [selection, setSelection] as const;
}
