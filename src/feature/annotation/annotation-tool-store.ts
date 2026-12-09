import type { AnnotationTool } from '@contract/api';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { LOCAL_STORAGE_KEY } from '@/shared/storage/storage-name';

export const PEN_COLORS = ['#111827', '#dc2626', '#2563eb', '#059669', '#ea580c', '#7c3aed'] as const;
export const HIGHLIGHTER_COLORS = ['#facc15', '#4ade80', '#60a5fa', '#f472b6'] as const;

// Widths are fractions of page width so a mark keeps its size at any zoom or screen.
export const PEN_WIDTHS = [0.0018, 0.003, 0.005] as const;
const HIGHLIGHTER_WIDTH_FACTOR = 5;
// Eraser reach is in screen pixels: it follows the finger, not the page.
export const ERASER_RADII_PX = [6, 12, 24] as const;
// A stylus can't be detected before it touches the screen, so any touch screen is offered the finger choice.
export const IS_TOUCH_SCREEN = navigator.maxTouchPoints > 0;

export type SizeLevel = 0 | 1 | 2;
export type DrawingTool = AnnotationTool | 'eraser';

interface AnnotationToolState {
  tool: DrawingTool;
  penColor: string;
  highlighterColor: string;
  widthLevel: SizeLevel;
  eraserLevel: SizeLevel;
  /** Off: only a stylus or mouse draws and fingers scroll and zoom, as in GoodNotes. On: one finger draws too. */
  fingerDraws: boolean;
  update: (patch: Partial<Omit<AnnotationToolState, 'update'>>) => void;
}

export const useAnnotationToolStore = create<AnnotationToolState>()(persist(
  set => ({
    tool: 'pen',
    penColor: PEN_COLORS[1],
    highlighterColor: HIGHLIGHTER_COLORS[0],
    widthLevel: 1,
    eraserLevel: 1,
    fingerDraws: true,
    update: patch => set(patch),
  }),
  {
    name: LOCAL_STORAGE_KEY.annotationTool,
    version: 2,
    // v2 turned finger drawing on by default; devices that saved the old default get it once, then keep their choice.
    migrate: (persisted, version) => (version < 2 ? { ...(persisted as AnnotationToolState), fingerDraws: true } : persisted) as AnnotationToolState,
  },
));

export function strokeStyleFor(tool: AnnotationTool, state: Pick<AnnotationToolState, 'penColor' | 'highlighterColor' | 'widthLevel'>) {
  const baseWidth = PEN_WIDTHS[state.widthLevel];
  return tool === 'pen'
    ? { color: state.penColor, width: baseWidth }
    : { color: state.highlighterColor, width: baseWidth * HIGHLIGHTER_WIDTH_FACTOR };
}
