import { and, asc, eq, ilike, inArray, ne, or } from 'drizzle-orm';
import type { z } from 'zod';
import type {
  listQuerySchema,
  scoreImportRequestSchema,
  ScoreImportResponse,
  ScoreSummary,
  scoreUpdateRequestSchema,
} from '../../../../contract/api';
import { db, type DbExecutor } from '../../db/client';
import { containsPattern, listOrdering } from '../../db/list-query';
import { part, score, setlist } from '../../db/schema';
import { notFound } from '../../http/http-error';
import { copyPartsInto } from '../part/part-copy';
import { insertPart } from '../part/part-repository';
import { withPdfRelease } from '../pdf/pdf-repository';
import type { VisibleSpaceKeys } from '../space/space-key';
import { requireScoreSpace, visibleScore } from './score-access';
import { claimScore, mergeScoreInto, sameIdentity } from './score-identity';
import { loadScoreSummary, toScoreSummaries } from './score-view';

type ListQuery = z.output<typeof listQuerySchema>;
type ScoreImport = Omit<z.output<typeof scoreImportRequestSchema>, 'space'>;
type ScoreUpdate = z.output<typeof scoreUpdateRequestSchema>;

export async function listScores(spaceKey: string, query: ListQuery): Promise<ScoreSummary[]> {
  const pattern = query.query ? containsPattern(query.query) : undefined;
  const rows = await db.select().from(score)
    .where(and(
      eq(score.spaceKey, spaceKey),
      pattern ? or(ilike(score.title, pattern), ilike(score.composer, pattern)) : undefined,
    ))
    .orderBy(...listOrdering({ created: score.createdAt, title: score.title, opened: score.lastOpenedAt }, query.sort, query.order))
    .limit(query.limit);
  return toScoreSummaries(db, rows);
}

export async function getScoreDetail(scoreId: string, spaces: VisibleSpaceKeys): Promise<ScoreSummary> {
  await requireScoreSpace(db, scoreId, spaces);
  return (await loadScoreSummary(db, scoreId))!;
}

/** A PDF whose title and composer match a score in the same space joins it as a new part. */
export async function importScore(spaceKey: string, request: ScoreImport): Promise<ScoreImportResponse> {
  return db.transaction(async transaction => {
    const claimed = await claimScore(transaction, spaceKey, request.title, request.composer);
    const partId = await insertPart(transaction, claimed.id, request);
    if (!claimed.isNew) await transaction.update(score).set({ updatedAt: new Date() }).where(eq(score.id, claimed.id));
    return {
      score: (await loadScoreSummary(transaction, claimed.id))!,
      partId,
      joinedExistingScore: !claimed.isNew,
    };
  });
}

type ScoreRow = typeof score.$inferSelect;

/**
 * Copies scores from one library into another inside the caller's transaction and returns the target scores
 * keyed by source id. A source whose identity already exists in the target merges into that score (which keeps
 * its own bpm); see copyPartsInto for which parts are appended. Parts point at the same content-addressed PDFs.
 */
export async function copyScoresInto(transaction: DbExecutor, sourceSpaceKey: string, targetSpaceKey: string, scoreIds: string[]): Promise<Map<string, ScoreRow>> {
  const uniqueIds = [...new Set(scoreIds)];
  if (uniqueIds.length === 0) return new Map();
  const sources = await transaction.select().from(score)
    .where(and(inArray(score.id, uniqueIds), eq(score.spaceKey, sourceSpaceKey)));
  if (sources.length !== uniqueIds.length) throw notFound('Score');

  const sourceParts = await transaction.select().from(part)
    .where(inArray(part.scoreId, uniqueIds))
    .orderBy(asc(part.position));
  const targetIdBySource = new Map<string, string>();
  // A fixed claim order keeps two simultaneous copies from each waiting on a score the other just created.
  for (const source of sources.sort((left, right) => identityKey(left).localeCompare(identityKey(right)))) {
    const target = await claimScore(transaction, targetSpaceKey, source.title, source.composer);
    const copiedCount = await copyPartsInto(transaction, sourceParts.filter(candidate => candidate.scoreId === source.id), target.id);
    if (target.isNew) {
      await transaction.update(score).set({ bpm: source.bpm }).where(eq(score.id, target.id));
    } else if (copiedCount > 0) {
      await transaction.update(score).set({ updatedAt: new Date() }).where(eq(score.id, target.id));
    }
    targetIdBySource.set(source.id, target.id);
  }

  const targets = await transaction.select().from(score).where(inArray(score.id, [...targetIdBySource.values()]));
  const targetById = new Map(targets.map(row => [row.id, row]));
  return new Map([...targetIdBySource].map(([sourceId, targetId]) => [sourceId, targetById.get(targetId)!]));
}

function identityKey(row: ScoreRow) {
  return `${row.title.toLowerCase()}\n${row.composer.toLowerCase()}`;
}

export async function copyScores(sourceSpaceKey: string, targetSpaceKey: string, scoreIds: string[]): Promise<ScoreSummary[]> {
  return db.transaction(async transaction => {
    const copies = await copyScoresInto(transaction, sourceSpaceKey, targetSpaceKey, scoreIds);
    return toScoreSummaries(transaction, [...new Map([...copies.values()].map(row => [row.id, row])).values()]);
  });
}

/**
 * A rename onto another score's identity merges this score into that one, which keeps its id:
 * the returned summary then has a different id from `scoreId`.
 */
export async function updateScore(scoreId: string, spaces: VisibleSpaceKeys, patch: ScoreUpdate): Promise<ScoreSummary> {
  return db.transaction(async transaction => {
    const [current] = await transaction.select().from(score).where(visibleScore(scoreId, spaces)).for('update');
    if (!current) throw notFound('Score');
    const title = patch.title ?? current.title;
    const composer = patch.composer ?? current.composer;
    const [twin] = await transaction.select().from(score)
      .where(and(sameIdentity(current.spaceKey, title, composer), ne(score.id, scoreId)))
      .limit(1);
    if (twin) await mergeScoreInto(transaction, current, twin);

    const survivorId = twin?.id ?? scoreId;
    const rows = await transaction.update(score).set({ ...patch, updatedAt: new Date() }).where(eq(score.id, survivorId)).returning();
    const [summary] = await toScoreSummaries(transaction, rows);
    return summary!;
  });
}

export async function deleteScore(scoreId: string, spaces: VisibleSpaceKeys) {
  await withPdfRelease(async (transaction, releasePdfs) => {
    await requireScoreSpace(transaction, scoreId, spaces);
    const partRows = await transaction.select({ sha256: part.pdfSha256 }).from(part).where(eq(part.scoreId, scoreId));
    await transaction.delete(score).where(eq(score.id, scoreId));
    releasePdfs(partRows.map(row => row.sha256));
  });
}

export async function markScoreOpened(scoreId: string, spaces: VisibleSpaceKeys) {
  const rows = await db.update(score).set({ lastOpenedAt: new Date() }).where(visibleScore(scoreId, spaces)).returning({ id: score.id });
  if (rows.length === 0) throw notFound('Score');
}

/** Removes a whole personal library (used when its account is deleted), releasing PDFs nothing else uses. */
export async function deleteSpaceLibrary(spaceKey: string) {
  await withPdfRelease(async (transaction, releasePdfs) => {
    await transaction.delete(setlist).where(eq(setlist.spaceKey, spaceKey));
    const partRows = await transaction.select({ sha256: part.pdfSha256 })
      .from(part)
      .innerJoin(score, eq(score.id, part.scoreId))
      .where(eq(score.spaceKey, spaceKey));
    await transaction.delete(score).where(eq(score.spaceKey, spaceKey));
    releasePdfs(partRows.map(row => row.sha256));
  });
}
