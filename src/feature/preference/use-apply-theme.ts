import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { useEffect, useRef } from 'react';
import { usePreferenceStore } from './preference-store';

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
    if (hasApplied.current && isChanging && 'startViewTransition' in document) document.startViewTransition(paint);
    else paint();
    hasApplied.current = true;
    // The Android app draws the page under transparent system bars, so only their icons need to follow the theme.
    if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light });
  }, [theme]);
}
