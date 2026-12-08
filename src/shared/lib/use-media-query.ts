import { useSyncExternalStore } from 'react';

/** Same condition as the `desktop` Tailwind variant in styles.css: room for the sidebar and a mouse or trackpad. */
export const DESKTOP_QUERY = '(min-width: 48rem) and (pointer: fine)';
/** Phones and tablets: their primary input is a finger. */
export const TOUCH_QUERY = '(pointer: coarse)';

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
