import { eq, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import { part, score } from '../../db/schema';

/**
 * Returns the position after the score's last part and locks the score row until the transaction ends.
 * Without the lock, simultaneous appends read the same max position and parts end up in no defined order.
 */
export async function claimNextPartPosition(transaction: DbExecutor, scoreId: string): Promise<number> {
  await transaction.select({ id: score.id }).from(score).where(eq(score.id, scoreId)).for('update');
  const [{ nextPosition }] = await transaction
    .select({ nextPosition: sql<number>`coalesce(max(${part.position}), -1)::int + 1` })
    .from(part)
    .where(eq(part.scoreId, scoreId));
  return nextPosition;
}
