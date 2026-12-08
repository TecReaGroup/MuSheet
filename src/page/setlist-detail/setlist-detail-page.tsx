import type { ScoreSummary, SetlistDetail } from '@contract/api';
import { ListMusic, Music, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { PartThumbnail } from '@/entity/part/part-thumbnail';
import { openingPart } from '@/entity/score/open-score';
import { describeParts } from '@/entity/score/score-card';
import { markSetlistOpened, useSetlistDetail, useUpdateSetlist } from '@/entity/setlist/setlist-api';
import { removeFromSetlistWithUndo, removeSetlistWithUndo, saveSetlistOrder } from '@/entity/setlist/setlist-change';
import { useDeclareActiveSpace } from '@/entity/space/active-space';
import { setlistCollectionPath } from '@/entity/space/space-path';
import { setlistStartPath, viewerPath } from '@/feature/performance-mode/setlist-route';
import { AddScoresDialog } from '@/feature/setlist-edit/add-scores-dialog';
import { SetlistFormDialog } from '@/feature/setlist-edit/setlist-form-dialog';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, useText } from '@/shared/i18n/text';
import { log } from '@/shared/lib/logger';
import { Button, IconButton } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { EntityHeader, EntityPageSkeleton } from '@/shared/ui/entity-header';
import { confirmDeletion } from '@/shared/ui/confirm-dialog';
import { SectionHeader } from '@/shared/ui/section-header';
import { SortableList, SortableRowCard } from '@/shared/ui/sortable-list';

const SETLIST_DETAIL_TEXT = defineText({
  'zh-CN': {
    notFound: '谱单不存在',
    addScores: '添加乐谱',
    emptyTitle: '谱单是空的',
    emptyDescription: '添加乐谱并拖动排序，演奏时翻过最后一页会自动进入下一首',
    editSetlist: '编辑谱单',
    removeScore: (title: string) => `从谱单移除《${title}》`,
    confirmDeleteSetlist: (name: string) => `删除谱单「${name}」？`,
    deleteSetlistCost: '谱单里的乐谱不会被删除',
  },
  en: {
    notFound: 'Setlist not found',
    addScores: 'Add scores',
    emptyTitle: 'This setlist is empty',
    emptyDescription: 'Add scores and drag to reorder; turning past the last page moves on to the next score.',
    editSetlist: 'Edit setlist',
    removeScore: (title: string) => `Remove "${title}" from the setlist`,
    confirmDeleteSetlist: (name: string) => `Delete setlist "${name}"?`,
    deleteSetlistCost: 'The scores in it will not be deleted',
  },
});

interface SetlistRowProps {
  setlist: SetlistDetail;
  score: ScoreSummary;
  index: number;
  dragHandle: ReactNode;
}

function SetlistRow({ setlist, score, index, dragHandle }: SetlistRowProps) {
  const navigate = useNavigate();
  const part = openingPart(score);
  const text = useText(SETLIST_DETAIL_TEXT);
  return (
    <SortableRowCard dragHandle={dragHandle}>
      <button
        type="button"
        disabled={!part}
        onClick={() => part && navigate(viewerPath(part.id, { id: setlist.id, index }))}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-tag text-left disabled:opacity-50"
      >
        <PartThumbnail pdf={part} className="h-14 w-10.5" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-semibold text-fg">{score.title}</span>
          <span className="mt-0.5 block truncate text-caption text-fg-quiet">
            {[score.composer, `${score.bpm} BPM`, describeParts(score)].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
      <IconButton label={text.removeScore(score.title)} variant="dangerGhost" onClick={() => removeFromSetlistWithUndo(setlist, score)}><X /></IconButton>
    </SortableRowCard>
  );
}

export function SetlistDetailPage() {
  const { setlistId } = useParams<{ setlistId: string }>();
  const navigate = useNavigate();
  const { data: setlist, isPending, isError } = useSetlistDetail(setlistId);
  useDeclareActiveSpace(setlist?.space);
  const updateSetlist = useUpdateSetlist(setlistId!);
  const [isEditing, setIsEditing] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const text = useText(SETLIST_DETAIL_TEXT);
  const commonText = useText(COMMON_TEXT);

  useEffect(() => {
    if (!setlistId) return;
    markSetlistOpened(setlistId).catch(error => log('warn', 'Setlist', 'Marking opened failed', { message: String(error) }));
  }, [setlistId]);

  if (isPending) return <EntityPageSkeleton />;
  if (isError || !setlist) return <EmptyState icon={<ListMusic />} title={text.notFound} action={<Button onClick={() => navigate(setlistCollectionPath('personal'))}>{commonText.backToLibrary}</Button>} />;

  const startPath = setlistStartPath(setlist);
  const deleteSetlist = async () => {
    if (!await confirmDeletion({ title: text.confirmDeleteSetlist(setlist.name), description: text.deleteSetlistCost })) return;
    navigate(setlistCollectionPath(setlist.space), { replace: true });
    removeSetlistWithUndo(setlist);
  };

  return (
    <div className="animate-fade-in">
      <EntityHeader
        kind="setlist"
        backTo={setlistCollectionPath(setlist.space)}
        title={setlist.name}
        subtitle={setlist.description || undefined}
        meta={commonText.scoreCount(setlist.scores.length)}
        actions={(
          <>
            <IconButton label={commonText.delete} variant="dangerGhost" onClick={() => void deleteSetlist()}><Trash2 /></IconButton>
            <IconButton label={commonText.edit} onClick={() => setIsEditing(true)}><Pencil /></IconButton>
          </>
        )}
      />

      {startPath && (
        <Button variant="setlist" size="lg" className="mb-10 w-full @xl:w-auto @xl:min-w-48" onClick={() => navigate(startPath)}>
          <Play fill="currentColor" />
          {commonText.play}
        </Button>
      )}

      <section>
        <SectionHeader
          icon={<Music />}
          title={commonText.score}
          action={<Button size="sm" variant="ghost" className="text-setlist hover:bg-setlist-soft hover:text-setlist" onClick={() => setIsAdding(true)}><Plus />{text.addScores}</Button>}
        />
        {setlist.scores.length === 0
          ? <EmptyState className="py-8" icon={<ListMusic />} title={text.emptyTitle} description={text.emptyDescription} action={<Button variant="setlist" onClick={() => setIsAdding(true)}>{text.addScores}</Button>} />
          : (
            <SortableList
              items={setlist.scores}
              getId={score => score.id}
              onReorder={scores => void saveSetlistOrder(setlist, scores)}
              renderItem={(score, index, handle) => <SetlistRow setlist={setlist} score={score} index={index} dragHandle={handle} />}
            />
          )}
      </section>

      <SetlistFormDialog
        open={isEditing}
        onOpenChange={setIsEditing}
        title={text.editSetlist}
        submitLabel={commonText.save}
        initial={{ name: setlist.name, description: setlist.description }}
        isSubmitting={updateSetlist.isPending}
        onSubmit={values => updateSetlist.mutate(values, { onSuccess: () => setIsEditing(false) })}
      />
      <AddScoresDialog setlist={setlist} open={isAdding} onOpenChange={setIsAdding} />
    </div>
  );
}
