import type { AndroidReleaseView } from '@contract/api';
import { BookOpen, Compass, Download, EllipsisVertical, Globe, MonitorDown, Share, SquareCheck, SquarePlus, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAndroidRelease } from '@/feature/app-release/android-release-api';
import { LocaleMenu } from '@/feature/preference/locale-menu';
import { useLocaleStore } from '@/shared/i18n/locale-store';
import { useText } from '@/shared/i18n/text';
import { formatByteSize } from '@/shared/lib/byte-size';
import { cn } from '@/shared/lib/class-name';
import { Button, buttonStyle } from '@/shared/ui/button';
import { Wordmark } from '@/shared/ui/logo';
import { PageGutter } from '@/shared/ui/page-gutter';
import { PageHeader } from '@/shared/ui/page-header';
import { AndroidIcon, AppleIcon, WindowsIcon } from '@/shared/ui/platform-icon';
import { Spinner } from '@/shared/ui/spinner';
import { DOWNLOAD_TEXT } from './download-text';
import { InstallGuideDialog, type InstallStep } from './install-guide-dialog';

interface PlatformTileProps {
  icon: ReactNode;
  name: ReactNode;
  detail: ReactNode;
  action: ReactNode;
}

function PlatformTile({ icon, name, detail, action }: PlatformTileProps) {
  return (
    // A row on phones, where three columns leave the buttons too narrow; a column tile from `sm` up.
    <li className="flex min-w-0 items-center gap-4 rounded-card border border-border p-4 text-left sm:flex-col sm:gap-0 sm:px-4 sm:pt-6 sm:pb-4 sm:text-center">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted text-[1.5rem] text-fg sm:size-14 sm:text-[1.75rem]">{icon}</span>
      <div className="min-w-0 flex-1 sm:mt-4 sm:flex-none">
        <p className="text-headline font-semibold text-fg">{name}</p>
        <div className="mt-0.5 flex flex-col gap-0.5 text-caption leading-snug text-fg-quiet tabular-nums sm:mt-1 sm:items-center">{detail}</div>
      </div>
      {/* Pinned to the bottom of a tile so the three buttons line up whatever each detail's height. */}
      <div className="w-32 shrink-0 sm:mt-auto sm:w-full sm:pt-5">{action}</div>
    </li>
  );
}

function AndroidReleaseDetail({ release }: { release: AndroidReleaseView }) {
  const text = useText(DOWNLOAD_TEXT);
  const locale = useLocaleStore(state => state.locale);
  const publishedDate = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(release.publishedAt));
  return (
    <>
      <span>{text.version(release.version)}</span>
      {/* On phones the size sits beside the name instead, keeping the row short. */}
      <span className="hidden sm:inline">{formatByteSize(release.byteSize)}</span>
      <span>{publishedDate}</span>
    </>
  );
}

function AndroidTile() {
  const text = useText(DOWNLOAD_TEXT);
  const release = useAndroidRelease();
  const detail = release.data
    ? <AndroidReleaseDetail release={release.data} />
    : release.isPending ? <Spinner className="size-4" /> : text.unavailable;

  return (
    <PlatformTile
      icon={<AndroidIcon />}
      name={release.data
        ? <>Android<span className="text-subhead font-normal text-fg-quiet tabular-nums sm:hidden"> · {formatByteSize(release.data.byteSize)}</span></>
        : 'Android'}
      detail={detail}
      action={release.data
        // A plain link: the browser streams the APK straight to disk instead of buffering it in JavaScript.
        ? (
            <a href={release.data.downloadUrl} download className={cn(buttonStyle({ variant: 'primary', size: 'sm' }), 'w-full min-w-0')}>
              <Download />
              <span className="truncate">{text.download}</span>
            </a>
          )
        : <Button variant="primary" size="sm" disabled className="w-full min-w-0"><Download /><span className="truncate">{text.download}</span></Button>}
    />
  );
}

// Icons follow the order of the steps in DOWNLOAD_TEXT.
const IOS_STEP_ICONS: LucideIcon[] = [Compass, Share, SquarePlus, SquareCheck];
const WINDOWS_STEP_ICONS: LucideIcon[] = [Globe, MonitorDown, EllipsisVertical, SquareCheck];

interface WebAppTileProps {
  icon: ReactNode;
  name: string;
  guideTitle: string;
  guideDescription: string;
  steps: InstallStep[];
}

/** Platforms without a native build install the web app; the tile opens the steps for that platform's browser. */
function WebAppTile({ icon, name, guideTitle, guideDescription, steps }: WebAppTileProps) {
  const text = useText(DOWNLOAD_TEXT);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  return (
    <>
      <PlatformTile
        icon={icon}
        name={name}
        // The web app is this very build, so its version is the bundled package.json version.
        detail={<><span>{text.version(__APP_VERSION__)}</span><span>{text.webApp}</span></>}
        action={<Button variant="primary" size="sm" className="w-full min-w-0" onClick={() => setIsGuideOpen(true)}><BookOpen /><span className="truncate">{text.installGuide}</span></Button>}
      />
      <InstallGuideDialog open={isGuideOpen} onOpenChange={setIsGuideOpen} title={guideTitle} description={guideDescription} steps={steps} />
    </>
  );
}

function withIcons(labels: ReactNode[], icons: LucideIcon[]): InstallStep[] {
  return labels.map((label, index) => ({ icon: icons[index], label }));
}

export function DownloadPage() {
  const text = useText(DOWNLOAD_TEXT);
  const origin = window.location.origin;
  // Keyed: the step copy places it inside an array of text and nodes.
  const siteLink = (
    <a key="site" href={origin} className="break-all font-semibold text-score underline decoration-score/30 underline-offset-3 transition-colors hover:decoration-score">
      {window.location.host}
    </a>
  );

  return (
    <main className="flex min-h-app flex-col bg-stone-100 dark:bg-canvas">
      <PageGutter>
        <PageHeader title={<Wordmark />} actions={<LocaleMenu />} />
      </PageGutter>

      <section className="flex flex-1 items-center justify-center px-5 pb-20">
        <div className="w-full max-w-2xl rounded-sheet border border-border bg-surface p-5 text-center shadow-subtle sm:p-10 dark:shadow-none">
          <h1 className="text-title font-semibold tracking-tight text-fg">{text.title}</h1>
          <p className="mt-2 text-subhead leading-relaxed text-fg-quiet">{text.subtitle}</p>
          <ul className="mt-6 grid grid-cols-1 gap-2 sm:mt-8 sm:grid-cols-3 sm:gap-3">
            <AndroidTile />
            <WebAppTile
              icon={<AppleIcon />}
              name="iOS"
              guideTitle={text.iosTitle}
              guideDescription={text.iosDescription}
              steps={withIcons(text.iosSteps(siteLink), IOS_STEP_ICONS)}
            />
            <WebAppTile
              icon={<WindowsIcon />}
              name="Windows"
              guideTitle={text.windowsTitle}
              guideDescription={text.windowsDescription}
              steps={withIcons(text.windowsSteps(siteLink), WINDOWS_STEP_ICONS)}
            />
          </ul>
          <p className="mt-6 text-caption leading-relaxed text-fg-subtle">{text.installHint}</p>
        </div>
      </section>
    </main>
  );
}
