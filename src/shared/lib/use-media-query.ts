import { useSyncExternalStore } from 'react';

/** Matches Tailwind's `md` breakpoint, where the desktop sidebar layout starts. */
export const DESKTOP_QUERY = '(min-width: 48rem)';

export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    onChange => {
      const media = window.matchMedia(query);
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
