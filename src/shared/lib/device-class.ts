import { TOUCH_QUERY } from './use-media-query';

// Shorter screen side (CSS px) from which a touch device counts as a tablet; the smallest iPad mini is 744.
const TABLET_MIN_SHORT_SIDE_PX = 600;

/** A touch device with a tablet-sized screen. Read once: the screen itself does not change size. */
export const IS_TABLET = window.matchMedia(TOUCH_QUERY).matches
  && Math.min(screen.width, screen.height) >= TABLET_MIN_SHORT_SIDE_PX;
