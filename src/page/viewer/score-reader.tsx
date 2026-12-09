import type { PartView, ScoreSummary, SetlistDetail, ViewerPart } from '@contract/api';
import { FileWarning } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { partKey } from '@/entity/part/part-api';
import { rememberLastPart } from '@/entity/score/open-score';
import { markScoreOpened, useUpdateScore } from '@/entity/score/score-api';
import { AnnotationToolbar } from '@/feature/annotation/annotation-toolbar';
import { useAnnotationBook } from '@/feature/annotation/use-annotation-book';
import { MetronomePanel } from '@/feature/metronome/metronome-panel';
import { useScoreTempoSync } from '@/feature/metronome/use-score-tempo-sync';
import { saveReadingPosition } from '@/feature/page-turn/reading-position';
import { usePageTurnKeys } from '@/feature/page-turn/use-page-turn-keys';
import {
  canShowSpread,
  nextPage,
  previousPage,
  type ViewLayout,
} from '@/feature/page-turn/view-position';
import { prefetchPdfPage } from '@/feature/pdf-render/pdf-page';
import { usePdfDocument } from '@/feature/pdf-render/use-pdf-document';
import { findPlayableIndex, preferredPart, rememberSetlistPosition, viewerPath } from '@/feature/performance-mode/setlist-route';
import { SetlistDrawer } from '@/feature/performance-mode/setlist-drawer';
import { usePreferenceStore } from '@/feature/preference/preference-store';
import { isPointerReservedForDrawing } from '@/feature/annotation/drawing-pointer-arbiter';
import { useViewerGesture, type TurnDirection } from '@/feature/viewer-gesture/use-viewer-gesture';
import { queryClient } from '@/shared/api/query-client';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { log } from '@/shared/lib/logger';
import { useElementSize } from '@/shared/lib/use-element-size';
import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';
import { PageStage, type StageSlot } from './page-stage';
import { PageTurnButton } from './page-turn-button';
import { ViewerBottomBar } from './viewer-bottom-bar';
import { layoutSlot, slotPitch } from './stage-layout';
import { ViewerTopBar } from './viewer-top-bar';
import { VIEWER_TEXT } from './viewer-text';

export interface SetlistContext {
  setlist: SetlistDetail;
  index: number;
}

interface ScoreReaderProps {
  score: ScoreSummary;
  part: PartView;
  initialPage: number;
  setlistContext?: SetlistContext;
}

function describePage(page: number, layout: ViewLayout, pageCount: number) {
  if (layout === 'spread' && page < pageCount) return `${page}–${page + 1} / ${pageCount}`;
  return `${page} / ${pageCount}`;
}

/** The reading surface for one part. Mounted per part (keyed by part id) so all reading state starts fresh. */
export function ScoreReader({ score, part, initialPage, setlistContext }: ScoreReaderProps) {
  const navigate = useNavigate();
  const isTwoPageView = usePreferenceStore(state => state.twoPageView);
  const text = useText(VIEWER_TEXT);
  const commonText = useText(COMMON_TEXT);
  const pdfState = usePdfDocument(part.sha256);
  const pdf = pdfState.status === 'ready' ? pdfState.pdf : null;
  const book = useAnnotationBook(part.id);
  const updateScore = useUpdateScore(score.id);
  useScoreTempoSync(score, patch => updateScore.mutate(patch));

  const stageRef = useRef<HTMLDivElement>(null);
  const box = useElementSize(stageRef);
  const [page, setPage] = useState(initialPage);
  const [isChromeVisible, setIsChromeVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isMetronomeOpen, setIsMetronomeOpen] = useState(false);
  const [isSetlistOpen, setIsSetlistOpen] = useState(false);
  const [lastDrawnPage, setLastDrawnPage] = useState(initialPage);

  const pageCount = pdf?.pageSizes.length ?? part.pageCount;
  const isSpreadAvailable = canShowSpread(box);
  const layout: ViewLayout = isTwoPageView && isSpreadAvailable ? 'spread' : 'single';
  // In a spread the toolbar's undo/redo/clear act on the sheet last drawn on.
  const toolbarPage = layout === 'spread' && lastDrawnPage === page + 1 ? lastDrawnPage : page;

  useEffect(() => {
    markScoreOpened(score.id).catch(error => log('warn', 'Viewer', 'Marking score opened failed', { message: String(error) }));
  }, [score.id]);

  useEffect(() => {
    saveReadingPosition(part.id, page);
  }, [part.id, page]);

  useEffect(() => {
    rememberLastPart(score.id, part.id);
  }, [score.id, part.id]);

  const setlistId = setlistContext?.setlist.id;
  useEffect(() => {
    if (setlistId) rememberSetlistPosition(setlistId, score.id);
  }, [setlistId, score.id]);

  const goToSetlistItem = useCallback((targetIndex: number, startPage: number | 'last') => {
    if (!setlistContext) return;
    const target = setlistContext.setlist.scores[targetIndex];
    const targetPart = target && preferredPart(target, part);
    if (!target || !targetPart) return;
    // The setlist already holds the next score, so seed the viewer query and skip a loading flash.
    queryClient.setQueryData<ViewerPart>(partKey.viewer(targetPart.id), { partId: targetPart.id, score: target });
    navigate(viewerPath(targetPart.id, { id: setlistContext.setlist.id, index: targetIndex }, startPage), { replace: true });
  }, [navigate, part, setlistContext]);

  const goToNeighbourSong = (direction: 1 | -1) => {
    if (!setlistContext) return;
    const targetIndex = findPlayableIndex(setlistContext.setlist.scores, setlistContext.index, direction);
    if (targetIndex < 0) return;
    goToSetlistItem(targetIndex, direction === 1 ? 1 : 'last');
  };

  const neighbourPages = { next: nextPage(page, layout, pageCount), previous: previousPage(page, layout) };
  const slots: StageSlot[] = pdf && box.width > 0
    ? [
      typeof neighbourPages.previous === 'number' && { offset: -1 as const, layout: layoutSlot(pdf.pageSizes, layout, neighbourPages.previous, box) },
      { offset: 0 as const, layout: layoutSlot(pdf.pageSizes, layout, page, box) },
      typeof neighbourPages.next === 'number' && { offset: 1 as const, layout: layoutSlot(pdf.pageSizes, layout, neighbourPages.next, box) },
    ].filter(slot => slot !== false)
    : [];
  const currentSlot = slots.find(slot => slot.offset === 0);

  function turn(direction: TurnDirection) {
    if (!pdf) return;
    const result = neighbourPages[direction];
    if (result === 'past-end') return goToNeighbourSong(1);
    if (result === 'before-start') return goToNeighbourSong(-1);
    setPage(result);
  }

  const gesture = useViewerGesture(stageRef, {
    page,
    viewport: box,
    content: currentSlot?.layout.bounds ?? { x: 0, y: 0, ...box },
    turnDistance: slotPitch(box),
    canTurn: { next: typeof neighbourPages.next === 'number', previous: typeof neighbourPages.previous === 'number' },
    isPointerReserved: isPointerReservedForDrawing,
    onTap: () => {
      if (!isEditing) setIsChromeVisible(visible => !visible);
    },
    onTurn: turn,
  });

  usePageTurnKeys(() => turn('next'), () => turn('previous'));

  // The neighbouring slots are already mounted; warm the one a further turn ahead.
  useEffect(() => {
    if (!pdf || box.width === 0) return;
    const ahead = page + (layout === 'spread' ? 4 : 2);
    if (ahead > pdf.pageSizes.length) return;
    for (const placement of layoutSlot(pdf.pageSizes, layout, ahead, box).pages) prefetchPdfPage(pdf, placement.pageNumber, placement.width, placement.height);
  }, [pdf, page, layout, box]);

  const startEditing = () => {
    setIsEditing(true);
    setIsChromeVisible(true);
  };

  const pageLabel = describePage(page, layout, pageCount);

  return (
    <div className="fixed inset-0 overflow-hidden bg-reader text-fg">
      <div ref={stageRef} className="absolute inset-0 overflow-hidden select-none">
        {pdf && slots.length > 0 && (
          <PageStage
            pdf={pdf}
            slots={slots}
            stage={box}
            camera={gesture.camera}
            cameraRef={gesture.cameraRef}
            trackRef={gesture.trackRef}
            strokesFor={page => (book.isSettled ? book.strokesOf(page) : undefined)}
            drawingFor={page => (isEditing && book.isLoaded ? {
              onStroke: stroke => {
                setLastDrawnPage(page);
                return book.addStroke(page, stroke);
              },
              onErase: index => {
                setLastDrawnPage(page);
                book.removeStroke(page, index);
              },
            } : undefined)}
          />
        )}
        {pdfState.status === 'loading' && <div className="absolute inset-0 flex items-center justify-center"><Spinner className="size-7 animate-deferred-in" /></div>}
        {pdfState.status === 'failed' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center" onPointerDown={event => event.stopPropagation()}>
            <FileWarning className="size-12 text-fg-subtle" />
            <p className="text-fg-muted">{text.loadFailed}</p>
            <Button onClick={() => window.location.reload()}>{commonText.retry}</Button>
          </div>
        )}
      </div>

      <ViewerTopBar
        score={score}
        part={part}
        visible={isChromeVisible && !isEditing}
        isSpreadAvailable={isSpreadAvailable}
        backFallback={setlistContext ? `/setlist/${setlistContext.setlist.id}` : `/score/${score.id}`}
        setlistName={setlistContext?.setlist.name}
        onSwitchPart={target => navigate(viewerPath(target.id, setlistContext && { id: setlistContext.setlist.id, index: setlistContext.index }), { replace: true })}
        onOpenSetlist={setlistContext && (() => setIsSetlistOpen(true))}
      />

      {isEditing
        ? (
          <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <AnnotationToolbar book={book} page={toolbarPage} onDone={() => setIsEditing(false)} />
          </div>
        )
        : (
          <>
            <PageTurnButton visible={isChromeVisible} onPrevious={() => turn('previous')} onNext={() => turn('next')} />
            <ViewerBottomBar
              visible={isChromeVisible}
              onAnnotate={startEditing}
              onToggleMetronome={() => setIsMetronomeOpen(open => !open)}
            />
          </>
        )}

      <span className="pointer-events-none absolute right-[max(1.5rem,env(safe-area-inset-right))] bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-10 text-subhead leading-none font-medium text-fg-subtle tabular-nums select-none">
        {pageLabel}
      </span>

      {isMetronomeOpen && (
        <>
          <div
            aria-hidden
            className="absolute inset-0 z-30"
            onPointerDown={event => {
              event.stopPropagation();
              setIsMetronomeOpen(false);
            }}
          />
          <div
            className={cn('absolute left-3 z-30 right-3 sm:right-auto sm:w-72', isEditing ? 'bottom-36' : 'bottom-[calc(5.75rem+env(safe-area-inset-bottom))]')}
            onPointerDown={event => event.stopPropagation()}
          >
            <MetronomePanel />
          </div>
        </>
      )}

      {setlistContext && (
        <SetlistDrawer
          setlist={setlistContext.setlist}
          currentIndex={setlistContext.index}
          open={isSetlistOpen}
          onOpenChange={setIsSetlistOpen}
          onSelect={index => {
            setIsSetlistOpen(false);
            if (index !== setlistContext.index) goToSetlistItem(index, 1);
          }}
        />
      )}
    </div>
  );
}
