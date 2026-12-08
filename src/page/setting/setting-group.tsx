import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

// Fits the widest switch label ("简体中文") at every tier, so stacked switches line up on both edges.
export const SETTING_SWITCH_WIDTH = 'w-48';

export function SettingGroup({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mb-8">
      {title && <h2 className="mb-2.5 px-1 text-caption font-semibold text-fg-quiet">{title}</h2>}
      <div className="divide-y divide-border overflow-hidden rounded-panel border border-border bg-surface">{children}</div>
    </section>
  );
}

export function SettingIconTile({ children }: { children: ReactNode }) {
  return <span className="flex size-9 shrink-0 items-center justify-center rounded-card bg-muted text-fg-muted [&_svg]:size-4.5">{children}</span>;
}

interface SettingRowProps {
  icon: ReactNode;
  title: string;
  description?: string;
  control: ReactNode;
}

export function SettingRow({ icon, title, description, control }: SettingRowProps) {
  return (
    // A control too wide to share the line (e.g. the theme switch on a phone) wraps below, right-aligned.
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5">
      <div className="flex min-w-0 flex-1 basis-40 items-center gap-3.5">
        <SettingIconTile>{icon}</SettingIconTile>
        <div className="min-w-0">
          <div className="text-body font-medium text-fg">{title}</div>
          {description && <div className="mt-0.5 text-caption leading-relaxed text-fg-quiet">{description}</div>}
        </div>
      </div>
      <div className="ml-auto flex max-w-full shrink-0 justify-end">{control}</div>
    </div>
  );
}

/** Whole-row link to a deeper settings page. */
export function SettingLinkRow({ icon, title, to }: { icon: ReactNode; title: string; to: string }) {
  return (
    <Link to={to} className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-muted/60 active:bg-muted">
      <SettingIconTile>{icon}</SettingIconTile>
      <span className="min-w-0 flex-1 truncate text-body font-medium text-fg">{title}</span>
      <ChevronRight className="size-5 shrink-0 text-fg-faint transition-[translate,color] group-hover:translate-x-0.5 group-hover:text-fg-muted motion-reduce:transform-none" />
    </Link>
  );
}
