import type { SetlistSummary } from '@contract/api';
import { Ellipsis } from 'lucide-react';
import { useNavigate } from 'react-router';
import { SetlistCard } from '@/entity/setlist/setlist-card';
import { SpaceLabel } from '@/entity/space/space-label';
import { useText } from '@/shared/i18n/text';
import { IconButton } from '@/shared/ui/button';
import { LIBRARY_ITEM_TEXT } from './library-item-text';

/** Setlist row shared by every setlist list. */
export function SetlistListItem({ setlist }: { setlist: SetlistSummary }) {
  const navigate = useNavigate();
  const text = useText(LIBRARY_ITEM_TEXT);
  const openSetlist = () => navigate(`/setlist/${setlist.id}`);
  return (
    <SetlistCard
      setlist={setlist}
      badge={<SpaceLabel space={setlist.space} />}
      onOpen={openSetlist}
      actions={<IconButton label={text.openAndEdit} className="size-9 text-fg-quiet" onClick={openSetlist}><Ellipsis /></IconButton>}
    />
  );
}
