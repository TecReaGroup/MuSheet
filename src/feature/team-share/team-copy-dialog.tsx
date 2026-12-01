import type { ScoreSummary } from '@contract/api';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { copyScoresToTeam, useScoreList } from '@/entity/score/score-api';
import { copySetlistsToTeam, useSetlistList } from '@/entity/setlist/setlist-api';
import { describeError } from '@/shared/api/http-client';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, readText, useText } from '@/shared/i18n/text';
import { log, serializeError } from '@/shared/lib/logger';
import { useSearchQuery } from '@/shared/lib/use-search-query';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { PickList, PickListSkeleton, toggleSelection, type PickItem } from '@/shared/ui/pick-list';
import { SearchField } from '@/shared/ui/search-field';

const TEAM_COPY_TEXT = defineText({
  'zh-CN': {
    scoreTitle: '从我的曲库导入乐谱',
    scoreDescription: '把选中的乐谱复制一份到团队。之后两边各自修改，互不影响；个人标注不会带过去',
    scoreSearch: '搜索我的乐谱',
    scoreEmpty: '你的曲库里还没有乐谱',
    scoreCopied: (count: number) => `已导入 ${count} 份乐谱到团队`,
    scoreMergeOne: (title: string) => `团队里已有《${title}》，导入后会合并到这份乐谱`,
    scoreMergeMany: (count: number) => `团队里已有其中 ${count} 份乐谱，导入后会合并到对应乐谱`,
    setlistTitle: '从我的曲库导入谱单',
    setlistDescription: '谱单和其中的乐谱会一起复制到团队，之后两边各自修改，互不影响',
    setlistSearch: '搜索我的谱单',
    setlistEmpty: '你的曲库里还没有谱单',
    setlistCopied: (count: number) => `已导入 ${count} 个谱单到团队`,
    submit: '导入',
    submitMany: (count: number) => `导入 ${count} 项`,
  },
  en: {
    scoreTitle: 'Import scores from my library',
    scoreDescription: 'Copies the selected scores into Team. The copies are edited independently; personal annotations stay private.',
    scoreSearch: 'Search my scores',
    scoreEmpty: 'Your library has no scores yet',
    scoreCopied: (count: number) => (count === 1 ? 'Imported 1 score into Team' : `Imported ${count} scores into Team`),
    scoreMergeOne: (title: string) => `Team already has "${title}"; it will be merged into that score`,
    scoreMergeMany: (count: number) => `Team already has ${count} of these scores; they will be merged into them`,
    setlistTitle: 'Import setlists from my library',
    setlistDescription: 'Setlists are copied into Team together with their scores; the copies are edited independently.',
    setlistSearch: 'Search my setlists',
    setlistEmpty: 'Your library has no setlists yet',
    setlistCopied: (count: number) => (count === 1 ? 'Imported 1 setlist into Team' : `Imported ${count} setlists into Team`),
    submit: 'Import',
    submitMany: (count: number) => `Import ${count}`,
  },
});

interface CopyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface CopyDialogFrameProps extends CopyDialogProps {
  title: string;
  description: string;
  searchPlaceholder: string;
  emptyMessage: string;
  tone: 'score' | 'setlist';
  /** Called with the debounced search text; returns the candidates to pick from. */
  useCandidates: (query: string | undefined) => { items: PickItem[]; isPending: boolean };
  /** Performs the copy and returns the toast to show. */
  copy: (ids: string[]) => Promise<string>;
  /** Warns about what the copy will do beyond a plain copy, given the current selection. */
  describeSelection?: (ids: string[]) => string | undefined;
}

function CopyDialogFrame({ open, onOpenChange, title, description, searchPlaceholder, emptyMessage, tone, useCandidates, copy, describeSelection }: CopyDialogFrameProps) {
  const text = useText(TEAM_COPY_TEXT);
  const commonText = useText(COMMON_TEXT);
  const { query, setQuery, settledQuery } = useSearchQuery();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isCopying, setIsCopying] = useState(false);
  const { items, isPending } = useCandidates(settledQuery || undefined);
  const selectionNotice = describeSelection?.(selectedIds);

  const close = () => {
    onOpenChange(false);
    setSelectedIds([]);
    setQuery('');
  };

  const submit = async () => {
    setIsCopying(true);
    try {
      toast.success(await copy(selectedIds));
      close();
    } catch (error) {
      log('warn', 'TeamShare', 'Copy to team failed', serializeError(error));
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
      {isPending
        ? <PickListSkeleton />
        : <PickList items={items} selectedIds={selectedIds} onToggle={id => setSelectedIds(current => toggleSelection(current, id))} tone={tone} emptyMessage={emptyMessage} />}
    </Dialog>
  );
}

function usePersonalScoreItems(query: string | undefined) {
  const commonText = useText(COMMON_TEXT);
  const { data = [], isPending } = useScoreList({ space: 'personal', query, sort: 'title', order: 'asc' });
  const items = data.map((score): PickItem => ({ id: score.id, kind: 'score', title: score.title, subtitle: score.composer || commonText.noComposer }));
  return { items, isPending };
}

function usePersonalSetlistItems(query: string | undefined) {
  const commonText = useText(COMMON_TEXT);
  const { data = [], isPending } = useSetlistList({ space: 'personal', query, sort: 'title', order: 'asc' });
  const items = data.map((setlist): PickItem => ({ id: setlist.id, kind: 'setlist', title: setlist.name, subtitle: commonText.scoreCount(setlist.scoreCount) }));
  return { items, isPending };
}

function identityKey(score: ScoreSummary) {
  return `${score.title.trim().toLowerCase()}
${score.composer.trim().toLowerCase()}`;
}

/** Personal scores whose title and composer already exist in Team, which the server merges instead of copying. */
function useTeamTwinTitles() {
  const { data: personalScores = [] } = useScoreList({ space: 'personal', sort: 'title', order: 'asc' });
  const { data: teamScores = [] } = useScoreList({ space: 'team', sort: 'title', order: 'asc' });
  return useMemo(() => {
    const teamIdentities = new Set(teamScores.map(identityKey));
    return new Map(personalScores.filter(score => teamIdentities.has(identityKey(score))).map(score => [score.id, score.title]));
  }, [personalScores, teamScores]);
}

export function TeamScoreCopyDialog(props: CopyDialogProps) {
  const text = useText(TEAM_COPY_TEXT);
  const teamTwinTitles = useTeamTwinTitles();
  const describeMerge = (ids: string[]) => {
    const mergedTitles = ids.flatMap(id => teamTwinTitles.get(id) ?? []);
    if (mergedTitles.length === 0) return undefined;
    return mergedTitles.length === 1 ? text.scoreMergeOne(mergedTitles[0]!) : text.scoreMergeMany(mergedTitles.length);
  };
  return (
    <CopyDialogFrame
      {...props}
      title={text.scoreTitle}
      description={text.scoreDescription}
      searchPlaceholder={text.scoreSearch}
      emptyMessage={text.scoreEmpty}
      tone="score"
      useCandidates={usePersonalScoreItems}
      copy={async ids => readText(TEAM_COPY_TEXT).scoreCopied((await copyScoresToTeam(ids)).length)}
      describeSelection={describeMerge}
    />
  );
}

export function TeamSetlistCopyDialog(props: CopyDialogProps) {
  const text = useText(TEAM_COPY_TEXT);
  return (
    <CopyDialogFrame
      {...props}
      title={text.setlistTitle}
      description={text.setlistDescription}
      searchPlaceholder={text.setlistSearch}
      emptyMessage={text.setlistEmpty}
      tone="setlist"
      useCandidates={usePersonalSetlistItems}
      copy={async ids => readText(TEAM_COPY_TEXT).setlistCopied((await copySetlistsToTeam(ids)).length)}
    />
  );
}
