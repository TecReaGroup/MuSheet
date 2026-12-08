import { PenLine } from 'lucide-react';
import { useMetronomeStore } from '@/feature/metronome/metronome-store';
import { useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { IconButton } from '@/shared/ui/button';
import { MetronomeIcon } from '@/shared/ui/metronome-icon';
import { VIEWER_TEXT } from './viewer-text';

interface ViewerBottomBarProps {
  visible: boolean;
  onAnnotate: () => void;
  onToggleMetronome: () => void;
}

const FLOATING_STYLE = 'rounded-full border border-border bg-surface/90 shadow-subtle backdrop-blur';
// PenLine and the metronome glyph fill the whole 24px grid, so they get a smaller box than the default to look balanced.
const SIDE_ICON_STYLE = '[&_svg]:size-5';

export function ViewerBottomBar({ visible, onAnnotate, onToggleMetronome }: ViewerBottomBarProps) {
  const isMetronomePlaying = useMetronomeStore(state => state.isPlaying);
  const text = useText(VIEWER_TEXT);

  return (
    <footer
      onPointerDown={event => event.stopPropagation()}
      className={cn(
        'pointer-events-none absolute bottom-0 left-0 z-20 flex items-center gap-2 pr-6 pl-[max(1.5rem,env(safe-area-inset-left))] pb-[max(1.5rem,env(safe-area-inset-bottom))] transition-[translate,opacity] duration-200 ease-out-quart',
        visible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0 [&_*]:pointer-events-none!',
      )}
    >
      <IconButton label={text.annotate} className={cn(FLOATING_STYLE, SIDE_ICON_STYLE, 'pointer-events-auto size-12')} onClick={onAnnotate}>
        <PenLine />
      </IconButton>
      <IconButton label={text.metronome} className={cn(FLOATING_STYLE, SIDE_ICON_STYLE, 'pointer-events-auto relative size-12')} onClick={onToggleMetronome}>
        <MetronomeIcon />
        {isMetronomePlaying && (
          <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-score" />
        )}
      </IconButton>
    </footer>
  );
}
