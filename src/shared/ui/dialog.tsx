import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import type { ReactNode } from 'react';
import { COMMON_TEXT } from '../i18n/common-text';
import { useText } from '../i18n/text';
import { cn } from '../lib/class-name';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Pinned between the header and the scrolling body, e.g. a search field that must stay visible. */
  toolbar?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

// Radix focuses the close button on open and the trigger on close, drawing a focus ring nobody asked for
function preventFocusRing(event: Event) {
  event.preventDefault();
}

/** Bottom sheet on phones, centered card from `sm` up — one component, layout decided by CSS. */
export function Dialog({ open, onOpenChange, title, description, toolbar, children, footer, className }: DialogProps) {
  const text = useText(COMMON_TEXT);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          onOpenAutoFocus={preventFocusRing}
          onCloseAutoFocus={preventFocusRing}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-panel bg-surface shadow-float outline-none',
            'data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in',
            'sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-modal',
            'sm:data-[state=closed]:animate-modal-out sm:data-[state=open]:animate-modal-in',
            className,
          )}
        >
          <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border sm:hidden" />
          <div className="flex items-start gap-3 px-6 pb-2 pt-4 sm:px-8 sm:pt-7">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="text-title font-semibold text-fg">{title}</DialogPrimitive.Title>
              {description
                ? <DialogPrimitive.Description className="mt-1 text-subhead text-fg-muted">{description}</DialogPrimitive.Description>
                : <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
            </div>
            <DialogPrimitive.Close className="-mr-2 rounded-card p-2 text-fg-subtle hover:bg-muted hover:text-fg" aria-label={text.close}>
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          {toolbar && <div className="px-6 pb-3 pt-2 sm:px-8">{toolbar}</div>}
          {/* Right padding is 8px short of the header's: the thin-scroll gutter fills the rest, keeping edges aligned.
              Without a footer the body is the sheet's last row, so it clears the home indicator itself. */}
          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain py-2 pl-6 pr-4 last:pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pl-8 sm:pr-6 sm:last:pb-7">{children}</div>
          {footer && <div className="flex justify-end gap-2 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pb-7">{footer}</div>}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
