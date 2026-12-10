import '../support/browser-global';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ScoreSummary, SetlistDetail } from '../../contract/api';
import { openingPart, rememberLastPart, scoreOpenPath } from '../../src/entity/score/open-score';
import { nextSortState } from '../../src/feature/library-search/sort-store';
import { clampBpm } from '../../src/feature/metronome/metronome-store';
import { findPlayableIndex, rememberSetlistPosition, setlistResumePath, setlistStartPath, viewerPath } from '../../src/feature/performance-mode/setlist-route';
import { createRecentRecord } from '../../src/shared/storage/recent-record';
import { LOCAL_STORAGE_KEY } from '../../src/shared/storage/storage-name';

function score(id: string, partIds: string[]): ScoreSummary {
  return {
    id, space: 'personal', title: id, composer: '', bpm: 120, createdAt: '', lastOpenedAt: '',
    parts: partIds.map(partId => ({ id: partId, name: `Part ${partId}`, description: '', sha256: 'x', pageCount: 1, hasThumbnail: false })),
  };
}

function setlist(scores: ScoreSummary[]): SetlistDetail {
  return { id: 'set-1', name: 'Set', space: 'personal', description: '', createdAt: '', lastOpenedAt: '', scoreCount: scores.length, scores };
}

test('sorting flips on the active key and picks a natural direction for a new one', () => {
  assert.deepEqual(nextSortState({ sort: 'created', order: 'desc' }, 'created'), { sort: 'created', order: 'asc' });
  assert.deepEqual(nextSortState({ sort: 'created', order: 'desc' }, 'title'), { sort: 'title', order: 'asc' });
  assert.deepEqual(nextSortState({ sort: 'title', order: 'asc' }, 'opened'), { sort: 'opened', order: 'desc' });
});

test('performance mode skips songs without parts and stops at either end', () => {
  const scores = [score('a', []), score('b', ['b1']), score('c', []), score('d', ['d1'])];
  assert.equal(findPlayableIndex(scores, -1, 1), 1);
  assert.equal(findPlayableIndex(scores, 1, 1), 3);
  assert.equal(findPlayableIndex(scores, 3, 1), -1);
  assert.equal(findPlayableIndex(scores, 3, -1), 1);
  assert.equal(findPlayableIndex(scores, 1, -1), -1);
  assert.equal(setlistStartPath(setlist([score('a', [])])), undefined);
  assert.equal(setlistStartPath(setlist(scores)), viewerPath('b1', { id: 'set-1', index: 1 }, 1));
});

test('resuming a setlist goes back to the song it was left on, or starts over when that song is gone', () => {
  const scores = [score('a', ['a1']), score('b', ['b1'])];
  rememberSetlistPosition('set-1', 'b');
  assert.equal(setlistResumePath(setlist(scores)), viewerPath('b1', { id: 'set-1', index: 1 }));
  assert.equal(setlistResumePath(setlist([score('a', ['a1'])])), viewerPath('a1', { id: 'set-1', index: 0 }, 1));
});

test('a score reopens on the part last read, and falls back when that part was deleted', () => {
  const piece = score('piece', ['p1', 'p2']);
  rememberLastPart('piece', 'p2');
  assert.equal(openingPart(piece)?.id, 'p2');
  assert.equal(openingPart(score('piece', ['p1']))?.id, 'p1');
  assert.equal(scoreOpenPath(score('empty', [])), '/score/empty');
});

test('a recent record keeps only the most recently written ids', () => {
  const record = createRecentRecord<number>(LOCAL_STORAGE_KEY.readingPosition, 3);
  for (const id of ['a', 'b', 'c', 'd']) record.write(id, 1);
  record.write('b', 2);
  assert.equal(record.read('a'), undefined);
  assert.equal(record.read('b'), 2);
  record.write('e', 1);
  assert.equal(record.read('c'), undefined, 'the least recent id should have been dropped');
  assert.equal(record.read('b'), 2);
});

test('a broken stored value falls back instead of throwing', () => {
  localStorage.setItem(LOCAL_STORAGE_KEY.lastPart, '{not json');
  assert.equal(openingPart(score('s', ['only']))?.id, 'only');
});

test('BPM is clamped to the server range and rounded', () => {
  assert.equal(clampBpm(5), 20);
  assert.equal(clampBpm(999), 300);
  assert.equal(clampBpm(97.6), 98);
});
