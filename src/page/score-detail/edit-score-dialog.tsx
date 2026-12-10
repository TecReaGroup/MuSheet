import { UNKNOWN_COMPOSER, type ScoreSummary } from '@contract/api';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useComposerSuggestions } from '@/entity/score/composer-suggestion';
import { useScoreList, useUpdateScore } from '@/entity/score/score-api';
import { hasIdentity } from '@/entity/score/score-identity';
import { useTitleSuggestions } from '@/entity/score/title-suggestion';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, useText } from '@/shared/i18n/text';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { Field } from '@/shared/ui/form-field';
import { SuggestionInput } from '@/shared/ui/suggestion-input';

const EDIT_SCORE_TEXT = defineText({
  'zh-CN': {
    title: '编辑乐谱',
    mergesIntoExisting: (scoreTitle: string) => `保存后将合并到已有乐谱《${scoreTitle}》，声部和谱单一起并入`,
  },
  en: {
    title: 'Edit score',
    mergesIntoExisting: (scoreTitle: string) => `Saving merges it into "${scoreTitle}" along with its parts and setlists`,
  },
});

interface EditScoreDialogProps {
  score: ScoreSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditScoreDialog({ score, open, onOpenChange }: EditScoreDialogProps) {
  const [title, setTitle] = useState(score.title);
  const [composer, setComposer] = useState(score.composer);
  const updateScore = useUpdateScore(score.id);
  const navigate = useNavigate();
  const { data: scores = [] } = useScoreList({ space: score.space, sort: 'title', order: 'asc' });
  const titleSuggestions = useTitleSuggestions(scores);
  const composerSuggestions = useComposerSuggestions(scores);
  const text = useText(EDIT_SCORE_TEXT);
  const commonText = useText(COMMON_TEXT);

  useEffect(() => {
    if (!open) return;
    setTitle(score.title);
    setComposer(score.composer);
  }, [open, score]);

  const twin = scores.find(other => other.id !== score.id && hasIdentity(other, title, composer));
  const canSave = title.trim().length > 0 && !updateScore.isPending;

  const save = () => updateScore.mutate(
    { title: title.trim(), composer: composer.trim() },
    {
      onSuccess: saved => {
        onOpenChange(false);
        // A merge keeps the other score; this one no longer exists.
        if (saved.id !== score.id) navigate(`/score/${saved.id}`, { replace: true });
      },
    },
  );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={text.title}
      footer={(
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>{commonText.cancel}</Button>
          <Button variant="primary" disabled={!canSave} onClick={save}>{commonText.save}</Button>
        </>
      )}
    >
      <form className="space-y-4 pb-2" onSubmit={event => { event.preventDefault(); if (canSave) save(); }}>
        <Field label={commonText.title} required>
          <SuggestionInput value={title} maxLength={120} suggestions={titleSuggestions} onChange={setTitle} />
        </Field>
        <Field label={commonText.composer} required>
          <SuggestionInput value={composer} maxLength={120} placeholder={UNKNOWN_COMPOSER} suggestions={composerSuggestions} onChange={setComposer} />
        </Field>
        {twin && <p className="text-caption text-fg-subtle">{text.mergesIntoExisting(twin.title)}</p>}
      </form>
    </Dialog>
  );
}
