import type { SortKey } from '@contract/api';
import { ArrowDown, ArrowUp, ChevronDown } from 'lucide-react';
import { defineText, useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { Button } from '@/shared/ui/button';
import { ListSortAscendingIcon, ListSortDescendingIcon } from '@/shared/ui/list-sort-icon';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/shared/ui/menu';
import type { SortState } from './sort-store';

const SORT_KEYS: SortKey[] = ['opened', 'created', 'title'];

const SORT_TEXT = defineText<{ label: Record<SortKey, string>; sortBy: (label: string) => string }>({
  'zh-CN': {
    label: { created: '最近添加', opened: '最近打开', title: '名称' },
    sortBy: label => `排序：${label}`,
  },
  en: {
    label: { created: 'Added', opened: 'Opened', title: 'Name' },
    sortBy: label => `Sort: ${label}`,
  },
});

interface SortMenuProps {
  state: SortState;
  onSelect: (sort: SortKey) => void;
}

/** Fixed-width so the toolbar doesn't jump when the label changes; re-picking the active key flips direction. */
export function SortMenu({ state, onSelect }: SortMenuProps) {
  const DirectionIcon = state.order === 'asc' ? ListSortAscendingIcon : ListSortDescendingIcon;
  const DirectionArrow = state.order === 'asc' ? ArrowUp : ArrowDown;
  const text = useText(SORT_TEXT);
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="secondary"
          aria-label={text.sortBy(text.label[state.sort])}
          className="group h-10 w-10 px-0 text-body font-medium text-fg-muted hover:text-fg data-[state=open]:bg-muted data-[state=open]:text-fg @xl:w-36 @xl:justify-start @xl:px-3.5 [&_svg]:size-4.5 [&_svg]:text-fg-subtle"
        >
          <DirectionIcon />
          <span className="hidden flex-1 text-center @xl:inline">{text.label[state.sort]}</span>
          <ChevronDown className="hidden transition-transform group-data-[state=open]:rotate-180 @xl:block" />
        </Button>
      </MenuTrigger>
      <MenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-36">
        {SORT_KEYS.map(key => {
          const isActive = key === state.sort;
          return (
            <MenuItem
              key={key}
              onSelect={() => onSelect(key)}
              className={cn('px-3 py-2 text-body', isActive ? 'font-medium text-score' : 'text-fg-muted data-[highlighted]:text-fg')}
            >
              <span className="flex-1">{text.label[key]}</span>
              {isActive && <DirectionArrow className="text-score!" />}
            </MenuItem>
          );
        })}
      </MenuContent>
    </Menu>
  );
}
