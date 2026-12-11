import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Dialog } from '@/shared/ui/dialog';

export interface InstallStep {
  icon: LucideIcon;
  label: ReactNode;
}

interface InstallGuideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  steps: InstallStep[];
}

/** Numbered steps for installing the web app from a browser that offers no install prompt the page can trigger. */
export function InstallGuideDialog({ open, onOpenChange, title, description, steps }: InstallGuideDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} description={description}>
      <ol className="flex flex-col gap-3">
        {steps.map(({ icon: Icon, label }, index) => (
          <li key={index} className="flex items-center gap-3 rounded-card bg-muted px-4 py-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-fg">
              <Icon className="size-4.5" />
            </span>
            <p className="min-w-0 flex-1 text-subhead text-fg">
              <span className="mr-1.5 font-semibold tabular-nums text-fg-quiet">{index + 1}</span>
              {label}
            </p>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
