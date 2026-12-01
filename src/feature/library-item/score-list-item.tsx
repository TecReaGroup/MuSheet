import type { ScoreSummary } from '@contract/api';
import { Ellipsis } from 'lucide-react';
import { useNavigate } from 'react-router';
import { scoreOpenPath } from '@/entity/score/open-score';
import { ScoreCard } from '@/entity/score/score-card';
import { SpaceLabel } from '@/entity/space/space-label';
import { useText } from '@/shared/i18n/text';
import { IconButton } from '@/shared/ui/button';
import { LIBRARY_ITEM_TEXT } from './library-item-text';

/** The row opens the reader; ⋯ is the way into the detail page. Every score list shares it. */
export function ScoreListItem({ score }: { score: ScoreSummary }) {
  const navigate = useNavigate();
  const text = useText(LIBRARY_ITEM_TEXT);
  return (
    <ScoreCard
      score={score}
      badge={<SpaceLabel space={score.space} />}
      onOpen={() => navigate(scoreOpenPath(score))}
      actions={<IconButton label={text.scoreDetails} className="size-9 text-fg-quiet" onClick={() => navigate(`/score/${score.id}`)}><Ellipsis /></IconButton>}
    />
  );
}
