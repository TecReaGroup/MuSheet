import type { PartView } from '@contract/api';
import { useEffect, useState } from 'react';
import { useUpdatePartDescription } from '@/entity/part/part-api';
import { PartDescriptionField } from '@/entity/part/part-description-field';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, useText } from '@/shared/i18n/text';
import { Button } from '@/shared/ui/button';
import { Dialog } from '@/shared/ui/dialog';

const EDIT_PART_TEXT = defineText({
  'zh-CN': { title: (part: string) => `编辑${part}声部` },
  en: { title: (part: string) => `Edit the ${part} part` },
});

interface EditPartDialogProps {
  part: PartView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditPartDialog({ part, open, onOpenChange }: EditPartDialogProps) {
  const [description, setDescription] = useState(part.description);
  const updateDescription = useUpdatePartDescription(part.id);
  const text = useText(EDIT_PART_TEXT);
  const commonText = useText(COMMON_TEXT);

  useEffect(() => {
    if (open) setDescription(part.description);
  }, [open, part]);

  const canSave = !updateDescription.isPending;
  const save = () => updateDescription.mutate(description.trim(), { onSuccess: () => onOpenChange(false) });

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
        <PartDescriptionField value={description} onChange={setDescription} />
      </form>
    </Dialog>
  );
}
