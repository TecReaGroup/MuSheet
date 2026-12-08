import type { PartView, ScoreSummary, SetlistDetail } from '@contract/api';
import { openingPart } from '@/entity/score/open-score';
import { createRecentRecord } from '@/shared/storage/recent-record';
import { LOCAL_STORAGE_KEY } from '@/shared/storage/storage-name';

const MAX_REMEMBERED_SETLISTS = 100;

// Keyed by score id, not index: a reorder after leaving must not resume on a different song.
const lastScoreBySetlist = createRecentRecord<string>(LOCAL_STORAGE_KEY.setlistPosition, MAX_REMEMBERED_SETLISTS);

export type StartPage = number | 'last';

/** Keeps the musician on their own part when moving to the next song, if that song has it. */
export function preferredPart(score: ScoreSummary, currentPart?: Pick<PartView, 'name'>) {
  return (currentPart && score.parts.find(part => part.name === currentPart.name)) ?? openingPart(score);
}

export function viewerPath(partId: string, setlist?: { id: string; index: number }, startPage?: StartPage) {
  const params = new URLSearchParams();
  if (setlist) {
    params.set('setlist', setlist.id);
    params.set('index', String(setlist.index));
  }
  if (startPage !== undefined) params.set('page', String(startPage));
  const query = params.toString();
  return query ? `/view/${partId}?${query}` : `/view/${partId}`;
}

/** Finds the next song in `direction` that actually has a part to show. */
export function findPlayableIndex(scores: ScoreSummary[], fromIndex: number, direction: 1 | -1) {
  for (let index = fromIndex + direction; index >= 0 && index < scores.length; index += direction) {
    if (scores[index]!.parts.length > 0) return index;
  }
  return -1;
}

/** Playing a setlist starts at page 1 of its first song that has a part; undefined when none has one. */
export function setlistStartPath(setlist: SetlistDetail) {
  const index = findPlayableIndex(setlist.scores, -1, 1);
  const score = setlist.scores[index];
  const part = score && openingPart(score);
  return part && viewerPath(part.id, { id: setlist.id, index }, 1);
}

export function rememberSetlistPosition(setlistId: string, scoreId: string) {
  lastScoreBySetlist.write(setlistId, scoreId);
}

/** Back to the song the setlist was left on, at its saved page; a fresh start when that song is gone or has no part. */
export function setlistResumePath(setlist: SetlistDetail) {
  const lastScoreId = lastScoreBySetlist.read(setlist.id);
  const index = setlist.scores.findIndex(score => score.id === lastScoreId);
  const score = setlist.scores[index];
  const part = score && openingPart(score);
  return part ? viewerPath(part.id, { id: setlist.id, index }) : setlistStartPath(setlist);
}
