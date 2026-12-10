import { otherSpace, type Space } from '@contract/api';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { copyScores, useScoreList } from '@/entity/score/score-api';
import { hasIdentity } from '@/entity/score/score-identity';
import { copySetlists, useSetlistList } from '@/entity/setlist/setlist-api';
import { describeError } from '@/shared/api/http-client';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, useText } from '@/shared/i18n/text';
import { log, serializeError } from '@/shared/lib/logger';
import { useSearchQuery } from '@/shared/lib/use-search-query';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { ResultSwap } from '@/shared/ui/page-arrival';
import { PickList, PickListSkeleton, toggleSelection, type PickItem } from '@/shared/ui/pick-list';
import { SearchField } from '@/shared/ui/search-field';

// Keyed by the library the copy goes into; the source is always the other one.
const SPACE_COPY_TEXT = defineText({
  'zh-CN': {
    scoreTitle: { team: '从我的曲库导入乐谱', personal: '从团队导入乐谱' },
    scoreDescription: {
      team: '把选中的乐谱连同标注复制一份到团队。之后两边各自修改，互不影响',
      personal: '把选中的乐谱连同标注复制一份到我的曲库。之后两边各自修改，互不影响',
    },
    scoreSearch: { team: '搜索我的乐谱', personal: '搜索团队乐谱' },
    scoreEmpty: { team: '你的曲库里还没有乐谱', personal: '团队里还没有乐谱' },
    targetName: { team: '团队', personal: '你的曲库' },
    scoreMergeOne: (target: string, title: string) => `${target}里已有《${title}》，导入后会合并到这份乐谱`,
    scoreMergeMany: (target: string, count: number) => `${target}里已有其中 ${count} 份乐谱，导入后会合并到对应乐谱`,
    setlistTitle: { team: '从我的曲库导入谱单', personal: '从团队导入谱单' },
    setlistDescription: {
      team: '谱单和其中的乐谱、标注会一起复制到团队，之后两边各自修改，互不影响',
      personal: '谱单和其中的乐谱、标注会一起复制到我的曲库，之后两边各自修改，互不影响',
    },
    setlistSearch: { team: '搜索我的谱单', personal: '搜索团队谱单' },
    setlistEmpty: { team: '你的曲库里还没有谱单', personal: '团队里还没有谱单' },
    submit: '导入',
    submitMany: (count: number) => `导入 ${count} 项`,
  },
  en: {
    scoreTitle: { team: 'Import scores from my library', personal: 'Import scores from Team' },
    scoreDescription: {
      team: 'Copies the selected scores and their annotations into Team. The copies are edited independently.',
      personal: 'Copies the selected scores and their annotations into your library. The copies are edited independently.',
    },
    scoreSearch: { team: 'Search my scores', personal: 'Search Team scores' },
    scoreEmpty: { team: 'Your library has no scores yet', personal: 'Team has no scores yet' },
    targetName: { team: 'Team', personal: 'Your library' },
    scoreMergeOne: (target: string, title: string) => `${target} already has "${title}"; it will be merged into that score`,
    scoreMergeMany: (target: string, count: number) => `${target} already has ${count} of these scores; they will be merged into them`,
    setlistTitle: { team: 'Import setlists from my library', personal: 'Import setlists from Team' },
    setlistDescription: {
      team: 'Setlists are copied into Team together with their scores and annotations; the copies are edited independently.',
      personal: 'Setlists are copied into your library together with their scores and annotations; the copies are edited independently.',
    },
    setlistSearch: { team: 'Search my setlists', personal: 'Search Team setlists' },
    setlistEmpty: { team: 'Your library has no setlists yet', personal: 'Team has no setlists yet' },
    submit: 'Import',
    submitMany: (count: number) => `Import ${count}`,
  },
});

interface CopyDialogProps {
  /** The library the copies go into. */
  to: Space;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface CopyDialogFrameProps extends Omit<CopyDialogProps, 'to'> {
  title: string;
  description: string;
  searchPlaceholder: string;
  emptyMessage: string;
  tone: 'score' | 'setlist';
  /** The library the candidates come from. */
  sourceSpace: Space;
  /** Called with the debounced search text; returns the candidates to pick from. */
  useCandidates: (space: Space, query: string | undefined) => { items: PickItem[]; isPending: boolean; isPlaceholderData: boolean };
  copy: (ids: string[]) => Promise<unknown>;
  /** Warns about what the copy will do beyond a plain copy, given the current selection. */
  describeSelection?: (ids: string[]) => string | undefined;
}

function CopyDialogFrame({ open, onOpenChange, sourceSpace, title, description, searchPlaceholder, emptyMessage, tone, useCandidates, copy, describeSelection }: CopyDialogFrameProps) {
  const text = useText(SPACE_COPY_TEXT);
  const commonText = useText(COMMON_TEXT);
  const { query, setQuery, settledQuery } = useSearchQuery();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isCopying, setIsCopying] = useState(false);
  const { items, isPending, isPlaceholderData } = useCandidates(sourceSpace, settledQuery || undefined);
  const selectionNotice = describeSelection?.(selectedIds);

  const close = () => {
    onOpenChange(false);
    setSelectedIds([]);
    setQuery('');
  };

  const submit = async () => {
    setIsCopying(true);
    try {
      await copy(selectedIds);
      close();
    } catch (error) {
      log('warn', 'SpaceCopy', 'Copy between libraries failed', serializeError(error));
      toast.error(describeError(error));
    } finally {
      setIsCopying(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={next => (next ? onOpenChange(true) : close())}
      title={title}
      description={description}
      toolbar={<SearchField value={query} onChange={setQuery} placeholder={searchPlaceholder} />}
      footer={(
        <>
          {selectionNotice && <p className="mr-auto min-w-0 self-center text-caption text-notice">{selectionNotice}</p>}
          <Button variant="ghost" onClick={close}>{commonText.cancel}</Button>
          <Button variant={tone === 'setlist' ? 'setlist' : 'primary'} disabled={selectedIds.length === 0 || isCopying} onClick={() => void submit()}>
            {selectedIds.length > 1 ? text.submitMany(selectedIds.length) : text.submit}
          </Button>
        </>
      )}
    >
      <ResultSwap requestKey={settledQuery} isPlaceholderData={isPlaceholderData}>
        {isPending
          ? <PickListSkeleton />
          : <PickList items={items} selectedIds={selectedIds} onToggle={id => setSelectedIds(current => toggleSelection(current, id))} tone={tone} emptyMessage={emptyMessage} />}
      </ResultSwap>
    </Dialog>
  );
}

function useScoreItems(space: Space, query: string | undefined) {
  const commonText = useText(COMMON_TEXT);
  const { data = [], isPending, isPlaceholderData } = useScoreList({ space, query, sort: 'title', order: 'asc' });
  const items = data.map((score): PickItem => ({ id: score.id, kind: 'score', title: score.title, subtitle: score.composer || commonText.noComposer }));
  return { items, isPending, isPlaceholderData };
}

function useSetlistItems(space: Space, query: string | undefined) {
  const commonText = useText(COMMON_TEXT);
  const { data = [], isPending, isPlaceholderData } = useSetlistList({ space, query, sort: 'title', order: 'asc' });
  const items = data.map((setlist): PickItem => ({ id: setlist.id, kind: 'setlist', title: setlist.name, subtitle: commonText.scoreCount(setlist.scoreCount) }));
  return { items, isPending, isPlaceholderData };
}

/** Source scores whose title and composer already exist in the target, which the server merges instead of copying. */
function useTwinTitles(to: Space) {
  const { data: sourceScores = [] } = useScoreList({ space: otherSpace(to), sort: 'title', order: 'asc' });
  const { data: targetScores = [] } = useScoreList({ space: to, sort: 'title', order: 'asc' });
  return useMemo(() => {
    return new Map(sourceScores
      .filter(source => targetScores.some(target => hasIdentity(target, source.title, source.composer)))
      .map(score => [score.id, score.title]));
  }, [sourceScores, targetScores]);
}

export function ScoreCopyDialog({ to, ...props }: CopyDialogProps) {
  const text = useText(SPACE_COPY_TEXT);
  const twinTitles = useTwinTitles(to);
  const describeMerge = (ids: string[]) => {
    const mergedTitles = ids.flatMap(id => twinTitles.get(id) ?? []);
    if (mergedTitles.length === 0) return undefined;
    return mergedTitles.length === 1
      ? text.scoreMergeOne(text.targetName[to], mergedTitles[0]!)
      : text.scoreMergeMany(text.targetName[to], mergedTitles.length);
  };
  return (
    <CopyDialogFrame
      {...props}
      title={text.scoreTitle[to]}
      description={text.scoreDescription[to]}
      searchPlaceholder={text.scoreSearch[to]}
      emptyMessage={text.scoreEmpty[to]}
      tone="score"
      sourceSpace={otherSpace(to)}
      useCandidates={useScoreItems}
      copy={ids => copyScores(to, ids)}
      describeSelection={describeMerge}
    />
  );
}

export function SetlistCopyDialog({ to, ...props }: CopyDialogProps) {
  const text = useText(SPACE_COPY_TEXT);
  return (
    <CopyDialogFrame
      {...props}
      title={text.setlistTitle[to]}
      description={text.setlistDescription[to]}
      searchPlaceholder={text.setlistSearch[to]}
      emptyMessage={text.setlistEmpty[to]}
      tone="setlist"
      sourceSpace={otherSpace(to)}
      useCandidates={useSetlistItems}
      copy={ids => copySetlists(to, ids)}
    />
  );
}
