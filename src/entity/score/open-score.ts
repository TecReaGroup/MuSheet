import type { ScoreSummary } from '@contract/api';
import { createRecentRecord } from '@/shared/storage/recent-record';
import { LOCAL_STORAGE_KEY } from '@/shared/storage/storage-name';

const MAX_REMEMBERED_SCORES = 300;

const lastPartByScore = createRecentRecord<string>(LOCAL_STORAGE_KEY.lastPart, MAX_REMEMBERED_SCORES);

export function rememberLastPart(scoreId: string, partId: string) {
  lastPartByScore.write(scoreId, partId);
}

/** The part this device last read, else the first; undefined when the score has none. A deleted part falls back too. */
export function openingPart(score: ScoreSummary) {
  const lastPartId = lastPartByScore.read(score.id);
  return score.parts.find(part => part.id === lastPartId) ?? score.parts[0];
}

/** Where tapping a score goes: straight into the viewer when it has a part, else to its detail page to add one. */
export function scoreOpenPath(score: ScoreSummary) {
  const part = openingPart(score);
  return part ? `/view/${part.id}` : `/score/${score.id}`;
}
