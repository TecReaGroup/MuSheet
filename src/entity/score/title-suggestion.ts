import type { ScoreSummary } from '@contract/api';
import { useMemo } from 'react';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { useText } from '@/shared/i18n/text';
import type { Suggestion } from '@/shared/ui/suggestion-input';

/**
 * Every title already in the library, with its composer and part count.
 * Titles repeat across composers; the first composer wins so the list keeps one row per title.
 */
export function useTitleSuggestions(scores: ScoreSummary[]): Suggestion[] {
  const commonText = useText(COMMON_TEXT);
  return useMemo(() => {
    const scoreByTitle = new Map<string, ScoreSummary>();
    for (const score of scores) {
      const titleKey = score.title.trim().toLowerCase();
      if (!scoreByTitle.has(titleKey)) scoreByTitle.set(titleKey, score);
    }
    return [...scoreByTitle.values()].map(score => ({
      value: score.title,
      meta: [score.composer, commonText.partCount(score.parts.length)].filter(Boolean).join(' · '),
    }));
  }, [scores, commonText]);
}
