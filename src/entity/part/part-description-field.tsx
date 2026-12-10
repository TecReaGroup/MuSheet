import { DESCRIPTION_MAX_LENGTH } from '@contract/api';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { defineText, useText } from '@/shared/i18n/text';
import { Field, TextInput } from '@/shared/ui/form-field';

const PART_DESCRIPTION_TEXT = defineText({
  'zh-CN': { placeholder: '例如：Capo 2、降半音，或给乐手的备注' },
  en: { placeholder: 'e.g. Capo 2, drop D, or notes for the player' },
});

interface PartDescriptionFieldProps {
  value: string;
  onChange: (description: string) => void;
}

export function PartDescriptionField({ value, onChange }: PartDescriptionFieldProps) {
  const text = useText(PART_DESCRIPTION_TEXT);
  const commonText = useText(COMMON_TEXT);
  return (
    <Field label={commonText.description}>
      <TextInput value={value} maxLength={DESCRIPTION_MAX_LENGTH} placeholder={text.placeholder} onChange={event => onChange(event.target.value)} />
    </Field>
  );
}
