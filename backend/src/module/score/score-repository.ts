import { and, asc, eq, ilike, inArray, ne, or, sql } from 'drizzle-orm';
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
import { HttpError, notFound } from '../../http/http-error';
import { insertPart } from '../part/part-repository';
import { withPdfRelease } from '../pdf/pdf-repository';
import { TEAM_SPACE_KEY, type VisibleSpaceKeys } from '../space/space-key';
import { requireScoreSpace, visibleScore } from './score-access';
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

/** Title plus composer, case-insensitive, identifies a score within its space. */
function sameIdentity(spaceKey: string, title: string, composer: string) {
  return and(
    eq(score.spaceKey, spaceKey),
    eq(sql`lower(${score.title})`, title.toLowerCase()),
    eq(sql`lower(${score.composer})`, composer.toLowerCase()),
  );
}

function identityKey(spaceKey: string, title: string, composer: string) {
  // JSON keeps the parts unambiguous whatever they contain (Postgres text cannot hold a NUL separator).
  return JSON.stringify(['score', spaceKey, title.toLowerCase(), composer.toLowerCase()]);
}

/**
 * Serialises, until the transaction ends, everything that checks whether an identity is taken and then claims it.
 * Without it, simultaneous imports of one piece each saw no score and each created one. An advisory lock rather
 * than a unique index: existing libraries may already hold such duplicates, which an index would refuse to build.
 * Keys are locked in sorted order, so two transactions locking several never deadlock.
 */
async function lockIdentities(transaction: DbExecutor, keys: string[]) {
  for (const key of [...new Set(keys)].sort()) {
    await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  }
}

/** A PDF whose title and composer match a score in the same space joins it as a new part. */
export async function importScore(spaceKey: string, request: ScoreImport): Promise<ScoreImportResponse> {
  return db.transaction(async transaction => {
    await lockIdentities(transaction, [identityKey(spaceKey, request.title, request.composer)]);
    const [existing] = await transaction.select({ id: score.id }).from(score)
      .where(sameIdentity(spaceKey, request.title, request.composer))
      .limit(1);
    const scoreId = existing?.id ?? (await transaction.insert(score)
      .values({ spaceKey, title: request.title, composer: request.composer })
      .returning({ id: score.id }))[0]!.id;

    const partId = await insertPart(transaction, scoreId, request);
    if (existing) await transaction.update(score).set({ updatedAt: new Date() }).where(eq(score.id, scoreId));
    return {
      score: (await loadScoreSummary(transaction, scoreId))!,
      partId,
      joinedExistingScore: Boolean(existing),
    };
  });
}

type ScoreRow = typeof score.$inferSelect;

/**
 * Copies personal scores into the team library inside the caller's transaction and returns the
 * team scores keyed by source id. A source whose identity already exists in Team merges into
 * that score by appending its parts. Parts point at the same content-addressed
 * PDFs; annotations stay behind because personal markings are private.
 */
export async function copyScoresIntoTeam(transaction: DbExecutor, personalSpaceKey: string, scoreIds: string[]): Promise<Map<string, ScoreRow>> {
  const uniqueIds = [...new Set(scoreIds)];
  if (uniqueIds.length === 0) return new Map();
  const sources = await transaction.select().from(score)
    .where(and(inArray(score.id, uniqueIds), eq(score.spaceKey, personalSpaceKey)));
  if (sources.length !== uniqueIds.length) throw notFound('Score');

  await lockIdentities(transaction, sources.map(source => identityKey(TEAM_SPACE_KEY, source.title, source.composer)));
  const sourceParts = await transaction.select().from(part)
    .where(inArray(part.scoreId, uniqueIds))
    .orderBy(asc(part.position));
  const teamScores = new Map<string, ScoreRow>();
  for (const source of sources) {
    const parts = sourceParts.filter(candidate => candidate.scoreId === source.id);
    const [twin] = await transaction.select().from(score)
      .where(sameIdentity(TEAM_SPACE_KEY, source.title, source.composer))
      .limit(1);
    teamScores.set(source.id, twin
      ? await mergePartsInto(transaction, twin, parts)
      : await insertTeamCopy(transaction, source, parts));
  }
  return teamScores;
}

type PartRow = typeof part.$inferSelect;

async function insertTeamCopy(transaction: DbExecutor, source: ScoreRow, parts: PartRow[]) {
  const [copy] = await transaction.insert(score).values({
    spaceKey: TEAM_SPACE_KEY,
    title: source.title,
    composer: source.composer,
    bpm: source.bpm,
  }).returning();
  if (parts.length > 0) {
    await transaction.insert(part).values(parts.map(({ name, description, pdfSha256, position }) => ({
      scoreId: copy!.id, name, description, pdfSha256, position,
    })));
  }
  return copy!;
}

/** Same rule as importing into an existing score: every part is appended after the existing ones. */
async function mergePartsInto(transaction: DbExecutor, target: ScoreRow, parts: PartRow[]) {
  for (const { name, description, pdfSha256 } of parts) {
    await insertPart(transaction, target.id, { partName: name, partDescription: description, pdfSha256 });
  }
  const [merged] = await transaction.update(score).set({ updatedAt: new Date() }).where(eq(score.id, target.id)).returning();
  return merged!;
}

export async function copyScoresToTeam(personalSpaceKey: string, scoreIds: string[]): Promise<ScoreSummary[]> {
  return db.transaction(async transaction => {
    const copies = await copyScoresIntoTeam(transaction, personalSpaceKey, scoreIds);
    return toScoreSummaries(transaction, [...copies.values()]);
  });
}

/** Rejects a rename onto another score's identity: that would need a merge, which editing never does. */
export async function updateScore(scoreId: string, spaces: VisibleSpaceKeys, patch: ScoreUpdate): Promise<ScoreSummary> {
  return db.transaction(async transaction => {
    const [current] = await transaction.select().from(score).where(visibleScore(scoreId, spaces));
    if (!current) throw notFound('Score');
    const title = patch.title ?? current.title;
    const composer = patch.composer ?? current.composer;
    await lockIdentities(transaction, [identityKey(current.spaceKey, title, composer)]);
    const [twin] = await transaction.select({ id: score.id }).from(score)
      .where(and(sameIdentity(current.spaceKey, title, composer), ne(score.id, scoreId)))
      .limit(1);
    if (twin) throw new HttpError(409, 'score_exists', 'Another score already has this title and composer');

    const rows = await transaction.update(score).set({ ...patch, updatedAt: new Date() }).where(eq(score.id, scoreId)).returning();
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
