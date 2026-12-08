import { FileWarning } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useViewerPart } from '@/entity/part/part-api';
import { markSetlistOpened, useSetlistDetail } from '@/entity/setlist/setlist-api';
import { useDeclareActiveSpace } from '@/entity/space/active-space';
import { useMetronomeStore } from '@/feature/metronome/metronome-store';
import { useAllowTabletLandscape } from '@/feature/orientation-lock/orientation-guard';
import { readSavedPage } from '@/feature/page-turn/reading-position';
import { clampPage } from '@/feature/page-turn/view-position';
import { useWakeLock } from '@/feature/performance-mode/use-wake-lock';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { useText } from '@/shared/i18n/text';
import { log } from '@/shared/lib/logger';
import { Button } from '@/shared/ui/button';
import { Spinner } from '@/shared/ui/spinner';
import { ScoreReader, type SetlistContext } from './score-reader';
import { VIEWER_TEXT } from './viewer-text';

/** `?page=last` (arriving backwards from the next song), an explicit number, or the saved bookmark. */
function resolveInitialPage(requested: string | null, partId: string, pageCount: number) {
  if (requested === 'last') return pageCount;
  const explicit = Number(requested);
  if (requested && Number.isFinite(explicit)) return clampPage(explicit, pageCount);
  return clampPage(readSavedPage(partId) ?? 1, pageCount);
}

export function ViewerPage() {
  const { partId } = useParams<{ partId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const text = useText(VIEWER_TEXT);
  const commonText = useText(COMMON_TEXT);
  const setlistId = searchParams.get('setlist') ?? undefined;
  const setlistIndex = Number(searchParams.get('index') ?? -1);
  const viewer = useViewerPart(partId);
  const setlist = useSetlistDetail(setlistId);
  useDeclareActiveSpace(viewer.data?.score.space);
  useWakeLock();
  useAllowTabletLandscape();

  // Leaving the viewer silences the metronome; moving between songs keeps it running.
  useEffect(() => () => useMetronomeStore.getState().stop(), []);

  // Playing a setlist straight from a list never passes its detail page, so the visit is recorded here too.
  useEffect(() => {
    if (!setlistId) return;
    markSetlistOpened(setlistId).catch(error => log('warn', 'Viewer', 'Marking setlist opened failed', { message: String(error) }));
  }, [setlistId]);

  const part = viewer.data?.score.parts.find(candidate => candidate.id === partId);
  const isWaitingForSetlist = Boolean(setlistId) && setlist.isPending;

  // A failed background refetch keeps the cached copy on screen; only a page with nothing to show falls back.
  if ((viewer.isError && !viewer.data) || (viewer.data && !part)) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-reader text-center">
        <FileWarning className="size-12 text-fg-subtle" />
        <p className="text-fg-muted">{text.notFound}</p>
        <Button onClick={() => navigate('/library', { replace: true })}>{commonText.backToLibrary}</Button>
      </div>
    );
  }

  if (!viewer.data || !part || isWaitingForSetlist) {
    return <div className="fixed inset-0 flex items-center justify-center bg-reader"><Spinner className="size-7 animate-deferred-in" /></div>;
  }

  const setlistContext: SetlistContext | undefined = setlist.data && setlistIndex >= 0 && setlist.data.scores[setlistIndex]?.id === viewer.data.score.id
    ? { setlist: setlist.data, index: setlistIndex }
    : undefined;

  return (
    <ScoreReader
      key={part.id}
      score={viewer.data.score}
      part={part}
      initialPage={resolveInitialPage(searchParams.get('page'), part.id, part.pageCount)}
      setlistContext={setlistContext}
    />
  );
}
