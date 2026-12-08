import { House, Library, UsersRound, type LucideIcon } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { UserCard } from '@/feature/auth/user-card';
import { useLibraryTotals, useRecentLists } from '@/page/home/home-page';
import { useLibraryOpeningLists } from '@/page/library/library-page';
import { defineText, useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { Wordmark } from '@/shared/ui/logo';
import { NavIndicator, navItemTransitionStyle } from '@/shared/ui/nav-indicator';
import { PageGutter } from '@/shared/ui/page-gutter';
import { PageOutlet } from '@/shared/ui/page-outlet';
import { ScrollContent } from '@/shared/ui/scroll-content';
import { Sidebar, SidebarLink } from '@/shared/ui/sidebar';

type NavKey = 'home' | 'library' | 'team';

const NAV_TEXT = defineText<Record<NavKey, string>>({
  'zh-CN': { home: '首页', library: '曲库', team: '团队' },
  en: { home: 'Home', library: 'Library', team: 'Team' },
});

interface NavItem {
  key: NavKey;
  to: string;
  icon: LucideIcon;
  end: boolean;
}

const SETTING_PATH = '/setting';

// Settings is reached from the account card (sidebar) or the avatar in each page header (mobile), not from the nav.
const NAV_ITEMS: NavItem[] = [
  { key: 'home', to: '/', icon: House, end: true },
  { key: 'library', to: '/library', icon: Library, end: false },
  { key: 'team', to: '/team', icon: UsersRound, end: false },
];

function SidebarNav() {
  const text = useText(NAV_TEXT);
  return (
    <Sidebar>
      <Wordmark size="md" className="px-2" />
      <nav className="mt-8 flex flex-1 flex-col gap-1">
        {NAV_ITEMS.map(({ key, to, icon, end }) => <SidebarLink key={to} name={key} to={to} label={text[key]} icon={icon} end={end} />)}
        <div className="mb-2 mt-auto">
          <UserCard to={SETTING_PATH} />
        </div>
      </nav>
    </Sidebar>
  );
}

function BottomNav() {
  const text = useText(NAV_TEXT);
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/85 backdrop-blur-lg desktop:hidden">
      <div className="flex">
        {NAV_ITEMS.map(({ key, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            viewTransition
            className={({ isActive }) => cn(
              'flex flex-1 flex-col items-center gap-1 pb-2 pt-2 text-micro font-medium transition-colors',
              isActive ? 'text-score' : 'text-fg-quiet',
            )}
          >
            {({ isActive }) => (
              <>
                <span className="relative flex h-8 w-14 items-center justify-center">
                  {isActive && <NavIndicator className="rounded-full bg-score-soft" />}
                  <Icon className="relative size-5.5" strokeWidth={isActive ? 2.25 : 2} style={navItemTransitionStyle(key)} />
                </span>
                {text[key]}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/**
 * Keeps the lists every nav tab opens on observed while the shell is up: a tab switch renders straight from cache
 * instead of a skeleton, and library edits refresh them in the background rather than after the switch.
 * Its own null component, so those fetches never re-render the shell.
 */
function NavTabListWarmer() {
  useLibraryTotals();
  useRecentLists();
  useLibraryOpeningLists('personal');
  useLibraryOpeningLists('team');
  return null;
}

/** Layout for pages whose whole content scrolls, title included. */
export function ScrollPageLayout() {
  return (
    <ScrollContent className="pb-(--shell-bottom-inset)">
      <PageGutter>
        <Outlet />
      </PageGutter>
    </ScrollContent>
  );
}

export function AppShell() {
  return (
    // The frame never scrolls; each page places its own ScrollContent and pads its end by `--shell-bottom-inset` to clear the bottom nav.
    <div className="h-app overflow-hidden">
      <NavTabListWarmer />
      <SidebarNav />
      <div className="h-full [--shell-bottom-inset:calc(6rem+env(safe-area-inset-bottom))] desktop:ml-64 desktop:[--shell-bottom-inset:3rem]">
        <PageOutlet className="h-full" />
      </div>
      <BottomNav />
    </div>
  );
}
