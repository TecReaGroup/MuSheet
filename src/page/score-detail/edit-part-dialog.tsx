import { UNKNOWN_COMPOSER, type PartView, type ScoreSummary } from '@contract/api';
import { useEffect, useState } from 'react';
import { useUpdatePart } from '@/entity/part/part-api';
import { PartDescriptionField } from '@/entity/part/part-description-field';
import { useComposerSuggestions } from '@/entity/score/composer-suggestion';
import { useScoreList } from '@/entity/score/score-api';
import { hasIdentity } from '@/entity/score/score-identity';
import { useTitleSuggestions } from '@/entity/score/title-suggestion';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, useText } from '@/shared/i18n/text';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';
import { Field } from '@/shared/ui/form-field';
import { SuggestionInput } from '@/shared/ui/suggestion-input';

const EDIT_PART_TEXT = defineText({
  'zh-CN': {
    title: (part: string) => `编辑${part}声部`,
    movesToExisting: (scoreTitle: string) => `保存后移到已有乐谱《${scoreTitle}》`,
    movesToNew: (scoreTitle: string) => `保存后移到新乐谱《${scoreTitle}》`,
  },
  en: {
    title: (part: string) => `Edit the ${part} part`,
    movesToExisting: (scoreTitle: string) => `Saving moves it to "${scoreTitle}"`,
    movesToNew: (scoreTitle: string) => `Saving moves it to a new score "${scoreTitle}"`,
  },
});

interface EditPartDialogProps {
  score: ScoreSummary;
  part: PartView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditPartDialog({ score, part, open, onOpenChange }: EditPartDialogProps) {
  const [title, setTitle] = useState(score.title);
  const [composer, setComposer] = useState(score.composer);
  const [description, setDescription] = useState(part.description);
  const updatePart = useUpdatePart(part.id);
  const { data: scores = [] } = useScoreList({ space: score.space, sort: 'title', order: 'asc' });
  const titleSuggestions = useTitleSuggestions(scores);
  const composerSuggestions = useComposerSuggestions(scores);
  const text = useText(EDIT_PART_TEXT);
  const commonText = useText(COMMON_TEXT);

  useEffect(() => {
    if (!open) return;
    setTitle(score.title);
    setComposer(score.composer);
    setDescription(part.description);
  }, [open, score, part]);

  const isMoving = !hasIdentity(score, title, composer);
  const destination = isMoving ? scores.find(other => hasIdentity(other, title, composer)) : undefined;
  const canSave = title.trim().length > 0 && !updatePart.isPending;

  const save = () => updatePart.mutate(
    { title: title.trim(), composer: composer.trim(), description: description.trim() },
    { onSuccess: () => onOpenChange(false) },
  );

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={text.title(part.name)}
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
        <PartDescriptionField value={description} onChange={setDescription} />
        {isMoving && (
          <p className="text-caption text-fg-subtle">
            {destination ? text.movesToExisting(destination.title) : text.movesToNew(title.trim())}
          </p>
        )}
      </form>
    </Dialog>
  );
}
