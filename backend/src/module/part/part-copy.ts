import { eq, inArray } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import { annotationPage, part } from '../../db/schema';
import { claimNextPartPosition } from './part-position';

type PartRow = typeof part.$inferSelect;
type AnnotationPageRow = typeof annotationPage.$inferSelect;

/** Pages that carry strokes; a cleared page is kept as an empty row for offline sync and annotates nothing. */
async function loadMarkedPages(transaction: DbExecutor, partIds: string[]) {
  const rows = partIds.length === 0 ? [] : await transaction.select().from(annotationPage).where(inArray(annotationPage.partId, partIds));
  const pagesByPart = new Map<string, AnnotationPageRow[]>();
  for (const row of rows) {
    if (row.strokes.length === 0) continue;
    pagesByPart.set(row.partId, [...(pagesByPart.get(row.partId) ?? []), row]);
  }
  return pagesByPart;
}

/** Strokes come back from jsonb with normalised key order, so equal annotations serialise identically. */
function contentKey(pdfSha256: string, pages: AnnotationPageRow[]) {
  const marks = [...pages].sort((left, right) => left.pageNumber - right.pageNumber).map(page => [page.pageNumber, page.strokes]);
  return JSON.stringify([pdfSha256, marks]);
}

/**
 * Appends copies of `sourceParts` (with their annotations) to the target score and returns how many were copied.
 * A part is skipped only when the target already has the same PDF with identical annotations, so copying again
 * never duplicates a part and never drops annotations that differ.
 */
export async function copyPartsInto(transaction: DbExecutor, sourceParts: PartRow[], targetScoreId: string): Promise<number> {
  if (sourceParts.length === 0) return 0;
  const targetParts = await transaction.select({ id: part.id, pdfSha256: part.pdfSha256 }).from(part).where(eq(part.scoreId, targetScoreId));
  const pagesByPart = await loadMarkedPages(transaction, [...sourceParts, ...targetParts].map(row => row.id));
  const presentContent = new Set(targetParts.map(row => contentKey(row.pdfSha256, pagesByPart.get(row.id) ?? [])));

  let copiedCount = 0;
  for (const source of sourceParts) {
    const pages = pagesByPart.get(source.id) ?? [];
    const key = contentKey(source.pdfSha256, pages);
    if (presentContent.has(key)) continue;
    presentContent.add(key);

    const position = await claimNextPartPosition(transaction, targetScoreId);
    const [copy] = await transaction.insert(part)
      .values({ scoreId: targetScoreId, name: source.name, description: source.description, pdfSha256: source.pdfSha256, position })
      .returning({ id: part.id });
    if (pages.length > 0) {
      await transaction.insert(annotationPage).values(pages.map(({ pageNumber, strokes, updatedAt }) => ({ partId: copy!.id, pageNumber, strokes, updatedAt })));
    }
    copiedCount += 1;
  }
  return copiedCount;
}
