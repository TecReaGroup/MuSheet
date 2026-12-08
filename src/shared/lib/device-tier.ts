import { useSyncExternalStore } from 'react';

export type DeviceTier = 'phone' | 'tablet' | 'desktop';

/** Room for the sidebar and a mouse or trackpad. */
const DESKTOP_QUERY = '(min-width: 48rem) and (pointer: fine)';
/** Phones and tablets: their primary input is a finger. */
export const TOUCH_QUERY = '(pointer: coarse)';
// Shorter screen side (CSS px) from which a touch device counts as a tablet; the smallest iPad mini is 744.
// Measured on the screen, not the viewport, so split-screen and rotation never demote a tablet to a phone.
const TABLET_MIN_SHORT_SIDE_PX = 600;

function detectDeviceTier(): DeviceTier {
  if (matchMedia(DESKTOP_QUERY).matches) return 'desktop';
  const hasTabletScreen = matchMedia(TOUCH_QUERY).matches && Math.min(screen.width, screen.height) >= TABLET_MIN_SHORT_SIDE_PX;
  return hasTabletScreen ? 'tablet' : 'phone';
}

let deviceTier = detectDeviceTier();
const tierListeners = new Set<() => void>();

function publishDeviceTier() {
  deviceTier = detectDeviceTier();
  document.documentElement.dataset.tier = deviceTier;
  tierListeners.forEach(notify => notify());
}

/**
 * Single source of the device tier: writes it to `<html data-tier>`, which the `tablet:` / `desktop:` variants
 * and the tier tokens in styles.css read, and keeps it current. Call once before the first render.
 */
export function syncDeviceTier() {
  publishDeviceTier();
  for (const query of [DESKTOP_QUERY, TOUCH_QUERY]) matchMedia(query).addEventListener('change', publishDeviceTier);
}

function subscribeDeviceTier(onChange: () => void) {
  tierListeners.add(onChange);
  return () => {
    tierListeners.delete(onChange);
  };
}

/** For behaviour that differs by tier (item counts, routing); styling goes through the CSS tier variants instead. */
export function useDeviceTier() {
  return useSyncExternalStore(subscribeDeviceTier, () => deviceTier);
}
