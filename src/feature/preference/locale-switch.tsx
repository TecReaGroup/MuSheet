import { useShallow } from 'zustand/react/shallow';
import { LOCALES, useLocaleStore, type Locale } from '@/shared/i18n/locale-store';
import { SegmentedControl } from '@/shared/ui/segmented-control';
import { LOCALE_LABEL } from './locale-menu';

export function LocaleSwitch({ label, className }: { label: string; className?: string }) {
  const { locale, setLocale } = useLocaleStore(useShallow(({ locale, setLocale }) => ({ locale, setLocale })));
  return (
    <SegmentedControl<Locale>
      label={label}
      className={className}
      value={locale}
      onChange={setLocale}
      options={LOCALES.map(option => ({ value: option, label: LOCALE_LABEL[option] }))}
    />
  );
}
