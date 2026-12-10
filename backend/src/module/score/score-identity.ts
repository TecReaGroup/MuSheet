import { and, eq, inArray, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import { part, score, setlistItem } from '../../db/schema';
import { claimNextPartPosition } from '../part/part-position';

type ScoreRow = typeof score.$inferSelect;

/** Title plus composer, case-insensitive, identifies a score within its space. */
export function sameIdentity(spaceKey: string, title: string, composer: string) {
  return and(
    eq(score.spaceKey, spaceKey),
    eq(sql`lower(${score.title})`, title.toLowerCase()),
    eq(sql`lower(${score.composer})`, composer.toLowerCase()),
  );
}

/**
 * Returns the score holding this identity in the space, creating it when none does.
 * The unique identity index makes a simultaneous claim wait for the first to commit and then find its score,
 * so two imports of one piece never create two scores.
 */
export async function claimScore(transaction: DbExecutor, spaceKey: string, title: string, composer: string) {
  const [created] = await transaction.insert(score)
    .values({ spaceKey, title, composer })
    .onConflictDoNothing()
    .returning({ id: score.id });
  if (created) return { id: created.id, isNew: true };
  const [existing] = await transaction.select({ id: score.id }).from(score).where(sameIdentity(spaceKey, title, composer));
  return { id: existing!.id, isNew: false };
}

function lastEditedAt(row: ScoreRow) {
  return row.updatedAt ?? row.createdAt;
}

function latestOpenedAt(left: Date | null, right: Date | null) {
  if (!left || !right) return left ?? right;
  return left > right ? left : right;
}

/**
 * Folds `source` into `target` and deletes `source`. Parts (with their annotations) are appended in order,
 * setlists that held `source` hold `target` instead, and the bpm of whichever score was edited last wins.
 */
export async function mergeScoreInto(transaction: DbExecutor, source: ScoreRow, target: ScoreRow) {
  const offset = await claimNextPartPosition(transaction, target.id);
  await transaction.update(part)
    .set({ scoreId: target.id, position: sql`${part.position} + ${offset}` })
    .where(eq(part.scoreId, source.id));

  const sharedSetlists = transaction.select({ id: setlistItem.setlistId }).from(setlistItem).where(eq(setlistItem.scoreId, target.id));
  await transaction.delete(setlistItem)
    .where(and(eq(setlistItem.scoreId, source.id), inArray(setlistItem.setlistId, sharedSetlists)));
  await transaction.update(setlistItem).set({ scoreId: target.id }).where(eq(setlistItem.scoreId, source.id));

  await transaction.delete(score).where(eq(score.id, source.id));
  await transaction.update(score).set({
    bpm: lastEditedAt(source) > lastEditedAt(target) ? source.bpm : target.bpm,
    createdAt: source.createdAt < target.createdAt ? source.createdAt : target.createdAt,
    lastOpenedAt: latestOpenedAt(source.lastOpenedAt, target.lastOpenedAt),
    updatedAt: new Date(),
  }).where(eq(score.id, target.id));
}
