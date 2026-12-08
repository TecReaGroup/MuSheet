import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { IDENTITY_CAMERA, type Camera } from './camera';
import { ViewerGestureEngine, type GestureLayers, type GestureTarget } from './viewer-gesture-engine';

export type { Camera } from './camera';
export type { TurnDirection } from './viewer-gesture-engine';

export interface ViewerGestureOptions extends GestureTarget {
  /** The page the track is centred on. When it or the content geometry changes, zoom and track reset in that same commit. */
  page: number;
}

/**
 * Zoom, pan, page-turn drags and taps for the reader stage. Frames are written straight to the DOM;
 * `camera` only updates once the view has settled, for rendering sharp detail at the new zoom.
 */
export function useViewerGesture(stageRef: RefObject<HTMLElement | null>, options: ViewerGestureOptions) {
  const [camera, setCamera] = useState<Camera>(IDENTITY_CAMERA);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const layers = useRef<GestureLayers>({ camera: null, track: null }).current;
  const engineRef = useRef<ViewerGestureEngine | null>(null);

  useLayoutEffect(() => {
    const engine = new ViewerGestureEngine(stageRef.current!, layers, () => optionsRef.current, setCamera);
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [stageRef, layers]);

  const { page, content, viewport } = options;
  // Layout effect: the new page must never paint even one frame under the old zoom or a half-slid track.
  useLayoutEffect(() => {
    engineRef.current?.recentre();
  }, [page, content.x, content.y, content.width, content.height, viewport.width, viewport.height]);

  const cameraRef = useCallback((element: HTMLElement | null) => {
    layers.camera = element;
    engineRef.current?.paint();
  }, [layers]);

  const trackRef = useCallback((element: HTMLElement | null) => {
    layers.track = element;
    engineRef.current?.paint();
  }, [layers]);

  return { camera, cameraRef, trackRef };
}
