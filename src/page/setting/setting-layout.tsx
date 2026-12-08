import { Navigate, useMatch, type RouteObject } from 'react-router';
import { useText } from '@/shared/i18n/text';
import { cn } from '@/shared/lib/class-name';
import { DESKTOP_QUERY, useMediaQuery } from '@/shared/lib/use-media-query';
import { BackButton, BackLink } from '@/shared/ui/back-button';
import { PageOutlet } from '@/shared/ui/page-outlet';
import { ScrollContent } from '@/shared/ui/scroll-content';
import { Sidebar, SidebarLink } from '@/shared/ui/sidebar';
import { AccountLinkCard } from './account-section';
import { SettingGroup, SettingLinkRow } from './setting-group';
import { SETTING_SECTIONS, useVisibleSettingSections } from './setting-section';
import { SETTING_TEXT, type SettingSectionKey } from './setting-text';

const SETTING_ROOT = '/setting';
const EXIT_TO = '/';
const ACCOUNT_SECTION_KEY: SettingSectionKey = 'account';
// Shared by the top bar and the content, so the bar's title lines up with the cards.
const PAGE_GUTTER_STYLE = 'px-4 sm:px-6 lg:px-10';
const COLUMN_STYLE = 'mx-auto max-w-2xl';

function SettingSidebar() {
  const text = useText(SETTING_TEXT);
  const sections = useVisibleSettingSections();
  return (
    <Sidebar>
      <div className="flex items-center gap-2">
        <BackLink to={EXIT_TO} />
        <span aria-hidden className="h-4 w-px bg-border" />
        <h1 className="px-2 text-body font-semibold text-fg-title">{text.setting}</h1>
      </div>
      <nav className="mt-6 flex flex-col gap-1">
        {sections.map(({ key, icon }) => <SidebarLink key={key} to={`${SETTING_ROOT}/${key}`} label={text.section[key]} icon={icon} />)}
      </nav>
    </Sidebar>
  );
}

/** Mobile only: the section list goes back to where settings was opened from, a section goes back to the list. */
function SettingTopBar() {
  const text = useText(SETTING_TEXT);
  const isSectionList = useMatch(SETTING_ROOT) !== null;
  // Only section routes exist under the root, so the param is always a section key.
  const sectionKey = useMatch(`${SETTING_ROOT}/:section`)?.params.section as SettingSectionKey | undefined;
  return (
    <div className={cn('sticky top-0 z-30 border-b border-border bg-canvas/85 pt-safe backdrop-blur-lg desktop:hidden', PAGE_GUTTER_STYLE)}>
      <div className={cn('flex items-center gap-2 py-2', COLUMN_STYLE)}>
        {/* Pulled out by its own padding so the arrow lines up with the cards below. */}
        <BackButton fallback={isSectionList ? EXIT_TO : SETTING_ROOT} className="-ml-2" />
        <span aria-hidden className="h-4 w-px bg-border" />
        <h1 className="truncate px-2 text-body font-semibold text-fg-title">{sectionKey ? text.section[sectionKey] : text.setting}</h1>
      </div>
    </div>
  );
}

function SectionList() {
  const text = useText(SETTING_TEXT);
  const sections = useVisibleSettingSections().filter(({ key }) => key !== ACCOUNT_SECTION_KEY);
  return (
    <>
      <SettingGroup>
        <AccountLinkCard to={ACCOUNT_SECTION_KEY} />
      </SettingGroup>
      <SettingGroup>
        {sections.map(({ key, icon: Icon }) => <SettingLinkRow key={key} to={key} icon={<Icon />} title={text.section[key]} />)}
      </SettingGroup>
    </>
  );
}

/** Desktop lists the sections in the sidebar, so the index opens the first one; mobile shows the list as its own page. */
function SettingIndex() {
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  return isDesktop ? <Navigate to={SETTING_SECTIONS[0].key} replace /> : <SectionList />;
}

function SectionHeading({ sectionKey }: { sectionKey: SettingSectionKey }) {
  const text = useText(SETTING_TEXT);
  // Mobile names the section in the top bar instead.
  return <h2 className="mb-4 hidden px-1 pt-10 text-title font-semibold tracking-tight text-fg-title desktop:block">{text.section[sectionKey]}</h2>;
}

export function SettingLayout() {
  return (
    <div className="h-dvh overflow-hidden">
      <SettingSidebar />
      <ScrollContent className="pb-[calc(3rem+env(safe-area-inset-bottom))] desktop:pl-64">
        <SettingTopBar />
        <div className={cn('mx-auto max-w-6xl', PAGE_GUTTER_STYLE)}>
          {/* Touch layouts centre the column; desktop keeps it beside the sidebar. */}
          <div className={cn('pt-6 sm:pt-10 desktop:mx-0 desktop:pt-0', COLUMN_STYLE)}>
            <PageOutlet />
          </div>
        </div>
      </ScrollContent>
    </div>
  );
}

export const SETTING_ROUTE: RouteObject = {
  path: SETTING_ROOT,
  element: <SettingLayout />,
  children: [
    { index: true, element: <SettingIndex /> },
    ...SETTING_SECTIONS.map(({ key, Content }) => ({
      path: key,
      element: (
        <>
          <SectionHeading sectionKey={key} />
          <Content />
        </>
      ),
    })),
  ],
};
