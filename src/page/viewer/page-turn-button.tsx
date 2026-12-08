import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { IconButton } from '@/shared/ui/button';
import { VIEWER_TEXT } from './viewer-text';

interface PageTurnButtonProps {
  visible: boolean;
  onPrevious: () => void;
  onNext: () => void;
}

const EDGE_STYLE = 'pointer-events-auto absolute top-1/2 size-12 -translate-y-1/2 text-[1.75rem] text-fg-subtle hover:bg-transparent hover:text-fg-muted';

export function PageTurnButton({ visible, onPrevious, onNext }: PageTurnButtonProps) {
  const text = useText(VIEWER_TEXT);

  return (
    <div
      onPointerDown={event => event.stopPropagation()}
      className={cn(
        'pointer-events-none absolute inset-0 z-20 transition-opacity duration-200',
        visible ? 'opacity-100' : 'opacity-0 [&_*]:pointer-events-none!',
      )}
    >
      <IconButton label={text.previousPage} className={cn(EDGE_STYLE, 'left-8')} onClick={onPrevious}>
        <ChevronLeft />
      </IconButton>
      <IconButton label={text.nextPage} className={cn(EDGE_STYLE, 'right-8')} onClick={onNext}>
        <ChevronRight />
      </IconButton>
    </div>
  );
}
