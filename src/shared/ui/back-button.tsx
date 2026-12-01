import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { COMMON_TEXT } from '../i18n/common-text';
import { useText } from '../i18n/text';
import { cn } from '../lib/class-name';
import { useGoBack } from '../lib/use-go-back';

const BACK_STYLE = 'group inline-flex shrink-0 items-center gap-1.5 rounded-card px-2 py-1.5 text-body font-medium text-fg-muted transition-colors hover:text-fg';

function BackLabel() {
  const text = useText(COMMON_TEXT);
  return (
    <>
      <ArrowLeft className="size-4.5 transition-transform duration-200 group-hover:-translate-x-0.5 motion-reduce:transform-none" />
      {text.back}
    </>
  );
}

/** Steps back through history; `fallback` is used when the page was opened directly. */
export function BackButton({ fallback, className }: { fallback: string; className?: string }) {
  const goBack = useGoBack(fallback);
  return <button type="button" onClick={goBack} className={cn(BACK_STYLE, className)}><BackLabel /></button>;
}

/** Leaves to a fixed route, for sections whose own history should not be replayed. */
export function BackLink({ to, className }: { to: string; className?: string }) {
  return <Link to={to} className={cn(BACK_STYLE, className)}><BackLabel /></Link>;
}
