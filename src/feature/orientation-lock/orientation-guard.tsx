import { RotateCcw } from 'lucide-react';
import { useEffect } from 'react';
import { create } from 'zustand';
import { defineText, useText } from '@/shared/i18n/text';
import { TOUCH_QUERY, useDeviceTier } from '@/shared/lib/device-tier';
import { useMediaQuery } from '@/shared/lib/use-media-query';

const LANDSCAPE_QUERY = '(orientation: landscape)';

const GUARD_TEXT = defineText({
  'zh-CN': { rotateToPortrait: '请竖屏使用' },
  en: { rotateToPortrait: 'Rotate to portrait' },
});

const useTabletLandscapeStore = create<{ isAllowed: boolean }>(() => ({ isAllowed: false }));

type LockableOrientation = ScreenOrientation & { lock?: (orientation: 'portrait' | 'any') => Promise<void> };

// NOTE: Only installed Android apps honour the lock; browsers and iOS reject it, so the overlay covers them.
function requestOrientationLock(orientation: 'portrait' | 'any') {
  (screen.orientation as LockableOrientation).lock?.(orientation).catch(() => {});
}

/** Lets a tablet turn to landscape while the caller is mounted. Phones stay portrait regardless. */
export function useAllowTabletLandscape() {
  useEffect(() => {
    useTabletLandscapeStore.setState({ isAllowed: true });
    return () => useTabletLandscapeStore.setState({ isAllowed: false });
  }, []);
}

/** Keeps touch devices in portrait, except tablets on screens that opt in through useAllowTabletLandscape. */
export function OrientationGuard() {
  const text = useText(GUARD_TEXT);
  // Pointer, not tier: a narrow desktop window falls to the phone tier but must never be asked to rotate.
  const isTouch = useMediaQuery(TOUCH_QUERY);
  const isTablet = useDeviceTier() === 'tablet';
  const isLandscape = useMediaQuery(LANDSCAPE_QUERY);
  const isTabletLandscapeAllowed = useTabletLandscapeStore(state => state.isAllowed);
  const mayRotate = !isTouch || (isTablet && isTabletLandscapeAllowed);

  useEffect(() => {
    if (isTouch) requestOrientationLock(mayRotate ? 'any' : 'portrait');
  }, [isTouch, mayRotate]);

  if (mayRotate || !isLandscape) return null;
  return (
    <div className="fixed inset-0 z-100 flex flex-col items-center justify-center gap-4 bg-canvas text-fg-muted">
      <RotateCcw className="size-10" />
      <p className="text-body font-medium">{text.rotateToPortrait}</p>
    </div>
  );
}
