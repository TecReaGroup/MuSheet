import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { LOCAL_STORAGE_KEY } from '@/shared/storage/storage-name';

export type ThemePreference = 'light' | 'dark';

// Bluetooth page-turn pedals present themselves as keyboards; these cover the common factory presets.
export const DEFAULT_NEXT_PAGE_KEYS = ['ArrowRight', 'ArrowDown', 'PageDown', ' '];
export const DEFAULT_PREVIOUS_PAGE_KEYS = ['ArrowLeft', 'ArrowUp', 'PageUp'];

interface PreferenceState {
  theme: ThemePreference;
  /** Only takes effect when the screen is wide enough to fit two pages at full height. */
  twoPageView: boolean;
  nextPageKeys: string[];
  previousPageKeys: string[];
  update: (patch: Partial<Omit<PreferenceState, 'update'>>) => void;
}

export const usePreferenceStore = create<PreferenceState>()(persist(
  set => ({
    theme: 'light',
    twoPageView: true,
    nextPageKeys: DEFAULT_NEXT_PAGE_KEYS,
    previousPageKeys: DEFAULT_PREVIOUS_PAGE_KEYS,
    update: patch => set(patch),
  }),
  {
    name: LOCAL_STORAGE_KEY.preference,
    version: 4,
    // v1 stored the removed half-page turn mode under `pageTurn`; v2 the night-score toggle now implied by the dark theme; v3 allowed the removed `system` theme.
    migrate: persisted => {
      const { pageTurn: _pageTurn, nightScore: _nightScore, ...rest } = persisted as Record<string, unknown>;
      return { ...rest, theme: rest.theme === 'dark' ? 'dark' : 'light' } as unknown as PreferenceState;
    },
  },
));
