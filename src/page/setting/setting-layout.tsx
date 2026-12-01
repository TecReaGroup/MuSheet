import { Navigate, useMatch, type RouteObject } from 'react-router';
import { useText } from '@/shared/i18n/text';
import { DESKTOP_QUERY, useMediaQuery } from '@/shared/lib/use-media-query';
import { BackButton, BackLink } from '@/shared/ui/back-button';
import { PageOutlet } from '@/shared/ui/page-outlet';
import { ScrollContent } from '@/shared/ui/scroll-content';
import { Sidebar, SidebarLink } from '@/shared/ui/sidebar';
import { SettingGroup, SettingLinkRow } from './setting-group';
import { SETTING_SECTIONS, useVisibleSettingSections } from './setting-section';
import { SETTING_TEXT, type SettingSectionKey } from './setting-text';

const SETTING_ROOT = '/setting';
const EXIT_TO = '/';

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
  const isSectionList = useMatch(SETTING_ROOT) !== null;
  return (
    <div className="sticky top-0 z-30 border-b border-border bg-canvas/85 pt-safe backdrop-blur-lg md:hidden">
      <div className="px-2 py-2"><BackButton fallback={isSectionList ? EXIT_TO : SETTING_ROOT} /></div>
    </div>
  );
}

function SectionList() {
  const text = useText(SETTING_TEXT);
  const sections = useVisibleSettingSections();
  return (
    <>
      <h1 className="mb-4 px-1 pt-6 text-[28px] font-bold leading-tight tracking-tight text-fg-title">{text.setting}</h1>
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
  return <h2 className="mb-4 px-1 pt-6 text-xl font-semibold tracking-tight text-fg-title md:pt-10">{text.section[sectionKey]}</h2>;
}

export function SettingLayout() {
  return (
    <div className="h-dvh overflow-hidden">
      <SettingSidebar />
      <ScrollContent className="pb-[calc(3rem+env(safe-area-inset-bottom))] md:pl-64">
        <SettingTopBar />
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl">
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
