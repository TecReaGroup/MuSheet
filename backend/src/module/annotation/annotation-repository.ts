import { and, eq, inArray, lt } from 'drizzle-orm';
import type { AnnotationBook, Stroke } from '../../../../contract/api';
import { db } from '../../db/client';
import { annotationPage, part, pdfFile, score } from '../../db/schema';
import { HttpError, notFound } from '../../http/http-error';
import type { VisibleSpaceKeys } from '../space/space-key';

// Annotations hang off parts, so a team score's markings are shared and a personal score's stay private.
async function requirePageCount(partId: string, spaces: VisibleSpaceKeys) {
  const [row] = await db.select({ pageCount: pdfFile.pageCount })
    .from(part)
    .innerJoin(pdfFile, eq(part.pdfSha256, pdfFile.sha256))
    .innerJoin(score, eq(score.id, part.scoreId))
    .where(and(eq(part.id, partId), inArray(score.spaceKey, [...spaces])));
  if (!row) throw notFound('Part');
  return row.pageCount;
}

export async function getAnnotationBook(partId: string, spaces: VisibleSpaceKeys): Promise<AnnotationBook> {
  await requirePageCount(partId, spaces);
  const rows = await db.select({ pageNumber: annotationPage.pageNumber, strokes: annotationPage.strokes, editedAt: annotationPage.updatedAt })
    .from(annotationPage)
    .where(eq(annotationPage.partId, partId));
  return {
    pages: Object.fromEntries(rows.map(row => [String(row.pageNumber), { strokes: row.strokes, editedAt: row.editedAt.toISOString() }])),
  };
}

/**
 * Replaces one page's strokes unless the stored page was edited later (last edit wins).
 * Cleared pages keep an empty row as a tombstone carrying the edit time.
 */
export async function saveAnnotationPage(partId: string, spaces: VisibleSpaceKeys, pageNumber: number, strokes: Stroke[], editedAt: Date) {
  const pageCount = await requirePageCount(partId, spaces);
  if (pageNumber > pageCount) throw new HttpError(400, 'page_out_of_range', `Part has ${pageCount} pages`);

  // A client clock running ahead would otherwise make its edit unbeatable by everyone else.
  const trustedEditedAt = new Date(Math.min(editedAt.getTime(), Date.now()));
  await db.insert(annotationPage)
    .values({ partId, pageNumber, strokes, updatedAt: trustedEditedAt })
    .onConflictDoUpdate({
      target: [annotationPage.partId, annotationPage.pageNumber],
      set: { strokes, updatedAt: trustedEditedAt },
      setWhere: lt(annotationPage.updatedAt, trustedEditedAt),
    });
}
