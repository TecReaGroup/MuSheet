import { asc, desc, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import type { SortKey, SortOrder } from '../../../contract/api';

export function containsPattern(text: string) {
  return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

interface SortableColumns {
  created: AnyColumn;
  title: AnyColumn;
  opened: AnyColumn;
}

/** Ties fall back to newest first. */
export function listOrdering(columns: SortableColumns, sort: SortKey, order: SortOrder): SQL[] {
  const direction = order === 'asc' ? asc : desc;
  switch (sort) {
    case 'created':
      return [direction(columns.created)];
    case 'title':
      return [direction(sql`lower(${columns.title})`), desc(columns.created)];
    case 'opened':
      return [direction(columns.opened), desc(columns.created)];
  }
}
