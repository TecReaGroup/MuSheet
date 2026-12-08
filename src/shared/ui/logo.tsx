import appIconUrl from '../asset/brand/app-icon.png';
import { cn } from '../lib/class-name';

// Brand face only; the text-* roles are for reading text and stay off the wordmark.
const WORDMARK_SIZE_STYLE = {
  sm: 'text-[1.875rem]',
  md: 'text-[2rem]',
  lg: 'text-[2.25rem]',
};

interface WordmarkProps {
  size?: keyof typeof WORDMARK_SIZE_STYLE;
  className?: string;
}

/** "MuSheet" in the brand face with the blue → teal → emerald sweep used on splash and home. */
export function Wordmark({ size = 'lg', className }: WordmarkProps) {
  return (
    <span className={cn('inline-block bg-linear-to-r from-brand-from via-brand-via to-brand-to bg-clip-text pb-0.5 font-brand leading-none text-transparent', WORDMARK_SIZE_STYLE[size], className)}>
      MuSheet
    </span>
  );
}

/** App icon tile; the artwork has its own white field, so it reads as an icon in both themes. */
export function AppIcon({ className }: { className?: string }) {
  return (
    <img
      src={appIconUrl}
      alt=""
      className={cn('size-10 shrink-0 rounded-[22%] bg-white ring-1 ring-black/5', className)}
    />
  );
}

