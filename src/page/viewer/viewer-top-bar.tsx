import type { PartView, ScoreSummary } from '@contract/api';
import { ChevronDown, Ellipsis, ListMusic } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAnnotationToolStore } from '@/feature/annotation/annotation-tool-store';
import { usePreferenceStore } from '@/feature/preference/preference-store';
import { COMMON_TEXT } from '@/shared/i18n/common-text';
import { useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { BackButton } from '@/shared/ui/back-button';
import { IconButton } from '@/shared/ui/button';
import { Menu, MenuCheckItem, MenuContent, MenuLabel, MenuTrigger } from '@/shared/ui/menu';
import { VIEWER_TEXT } from './viewer-text';

interface ViewerTopBarProps {
  score: ScoreSummary;
  part: PartView;
  visible: boolean;
  isSpreadAvailable: boolean;
  backFallback: string;
  setlistName?: string;
  onSwitchPart: (part: PartView) => void;
  onOpenSetlist?: () => void;
}

// The title trigger is ~3px taller below than the 40px icon button, so this offset lines both menus up just under the bar.
const MORE_MENU_OFFSET = 9;
// A stylus can't be detected before it touches the screen, so any touch screen is offered the choice.
const IS_TOUCH_SCREEN = navigator.maxTouchPoints > 0;

export function ViewerTopBar({ score, part, visible, isSpreadAvailable, backFallback, setlistName, onSwitchPart, onOpenSetlist }: ViewerTopBarProps) {
  const text = useText(VIEWER_TEXT);
  const commonText = useText(COMMON_TEXT);
  const { theme, twoPageView, update } = usePreferenceStore(useShallow(({ theme, twoPageView, update }) => ({ theme, twoPageView, update })));
  const { fingerDraws, update: updateTool } = useAnnotationToolStore(useShallow(({ fingerDraws, update }) => ({ fingerDraws, update })));

  return (
    <header
      onPointerDown={event => event.stopPropagation()}
      className={cn(
        'pt-safe absolute inset-x-0 top-0 z-20 border-b border-border bg-surface/80 shadow-faint backdrop-blur-xl backdrop-saturate-150 transition-all duration-200',
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-full opacity-0',
      )}
    >
      <div className="flex h-14 items-center gap-1 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]">
        {/* Equal-growing side slots keep the title centred on the bar whichever buttons are present. */}
        <div className="flex flex-1 basis-0">
          <BackButton fallback={backFallback} />
        </div>

        <div className="flex min-w-0 justify-center">
          <Menu>
            <MenuTrigger asChild>
              <button type="button" className="min-w-0 max-w-full rounded-card px-3 py-1 text-center hover:bg-muted">
                <span className="flex items-center justify-center gap-1">
                  <span className="truncate text-body font-semibold">{score.title}</span>
                  {score.parts.length > 1 && <ChevronDown className="size-4 shrink-0 text-fg-subtle" />}
                </span>
                <span className="block truncate text-caption text-fg-muted">
                  {[score.composer, part.name, setlistName].filter(Boolean).join(' · ')}
                </span>
              </button>
            </MenuTrigger>
            <MenuContent align="center">
              <MenuLabel>{text.switchPart}</MenuLabel>
              {score.parts.map(candidate => (
                <MenuCheckItem key={candidate.id} checked={candidate.id === part.id} onSelect={() => onSwitchPart(candidate)}>
                  {candidate.name}
                </MenuCheckItem>
              ))}
            </MenuContent>
          </Menu>
        </div>

        <div className="flex flex-1 basis-0 justify-end gap-1">
          {onOpenSetlist && <IconButton label={commonText.setlist} className="text-fg-quiet" onClick={onOpenSetlist}><ListMusic /></IconButton>}
          <Menu>
            <MenuTrigger asChild>
              <IconButton label={commonText.more} className="text-fg-quiet"><Ellipsis /></IconButton>
            </MenuTrigger>
            <MenuContent sideOffset={MORE_MENU_OFFSET}>
              {isSpreadAvailable && <MenuCheckItem checked={twoPageView} onCheckedChange={checked => update({ twoPageView: checked })}>{text.twoPageView}</MenuCheckItem>}
              <MenuCheckItem checked={theme === 'dark'} onCheckedChange={checked => update({ theme: checked ? 'dark' : 'light' })}>{text.darkTheme}</MenuCheckItem>
              {IS_TOUCH_SCREEN && <MenuCheckItem checked={fingerDraws} onCheckedChange={checked => updateTool({ fingerDraws: checked })}>{text.fingerDraws}</MenuCheckItem>}
            </MenuContent>
          </Menu>
        </div>
      </div>
    </header>
  );
}
