import { useEffect, useRef } from 'react';
import { usePreferenceStore } from './preference-store';

// Marks the view transition as a theme switch: tab navigations swap instantly, only this one cross-fades (see styles.css).
const THEME_FADE_CLASS = 'theme-fade';

function crossFadeTheme(paint: () => void) {
  const root = document.documentElement;
  root.classList.add(THEME_FADE_CLASS);
  document.startViewTransition(paint).finished.finally(() => root.classList.remove(THEME_FADE_CLASS));
}

export function useApplyTheme() {
  const theme = usePreferenceStore(state => state.theme);
  // The first apply happens at boot and must land instantly; only later switches cross-fade.
  const hasApplied = useRef(false);

  useEffect(() => {
    const isDark = theme === 'dark';
    const paint = () => {
      document.documentElement.classList.toggle('dark', isDark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#09090b' : '#f9fafb');
    };
    const isChanging = document.documentElement.classList.contains('dark') !== isDark;
    if (hasApplied.current && isChanging && 'startViewTransition' in document) crossFadeTheme(paint);
    else paint();
    hasApplied.current = true;
  }, [theme]);
}
