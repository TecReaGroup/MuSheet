import type { SetlistSummary } from '@contract/api';
import { Ellipsis } from 'lucide-react';
import { useNavigate } from 'react-router';
import { loadSetlistDetail } from '@/entity/setlist/setlist-api';
import { SetlistCard } from '@/entity/setlist/setlist-card';
import { SpaceLabel } from '@/entity/space/space-label';
import { setlistResumePath } from '@/feature/performance-mode/setlist-route';
import { useText } from '@/shared/i18n/text';
import { log } from '@/shared/lib/logger';
import { IconButton } from '@/shared/ui/button';
import { LIBRARY_ITEM_TEXT } from './library-item-text';

/** The row resumes playing the setlist where it was left; ⋯ is the way into the detail page. Every setlist list shares it. */
export function SetlistListItem({ setlist }: { setlist: SetlistSummary }) {
  const navigate = useNavigate();
  const text = useText(LIBRARY_ITEM_TEXT);
  const detailPath = `/setlist/${setlist.id}`;

  // A setlist with nothing playable, or one that cannot load, lands on its detail page to add scores or show the error.
  const playSetlist = async () => {
    try {
      navigate(setlistResumePath(await loadSetlistDetail(setlist.id)) ?? detailPath);
    } catch (error) {
      log('warn', 'Setlist', 'Loading setlist to play failed', { message: String(error) });
      navigate(detailPath);
    }
  };

  return (
    <SetlistCard
      setlist={setlist}
      badge={<SpaceLabel space={setlist.space} />}
      onOpen={() => void playSetlist()}
      actions={<IconButton label={text.setlistDetails} className="size-9 text-fg-quiet" onClick={() => navigate(detailPath)}><Ellipsis /></IconButton>}
    />
  );
}
