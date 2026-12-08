import { Trash2 } from 'lucide-react';
import { AlertDialog } from 'radix-ui';
import { create } from 'zustand';
import { COMMON_TEXT } from '../i18n/common-text';
import { useText } from '../i18n/text';
import { cn } from '../lib/class-name';
import { buttonStyle } from './button';

interface DeletionPrompt {
  title: string;
  /** What else goes with it, so the user knows the real cost before confirming. */
  description?: string;
}

interface DeletionPromptState {
  isOpen: boolean;
  /** Kept after closing so the text doesn't vanish during the exit animation. */
  prompt: DeletionPrompt;
  settle: (isConfirmed: boolean) => void;
}

const useDeletionPromptStore = create<DeletionPromptState>()(() => ({
  isOpen: false,
  prompt: { title: '' },
  settle: () => {},
}));

function settlePrompt(isConfirmed: boolean) {
  const { isOpen, settle } = useDeletionPromptStore.getState();
  if (!isOpen) return;
  useDeletionPromptStore.setState({ isOpen: false });
  settle(isConfirmed);
}

/** Asks before a destructive action; resolves false on cancel, dismiss, or when a newer prompt replaces it. */
export function confirmDeletion(prompt: DeletionPrompt): Promise<boolean> {
  settlePrompt(false);
  return new Promise(resolve => useDeletionPromptStore.setState({ isOpen: true, prompt, settle: resolve }));
}

/**
 * Mounted once at the app root so non-React callers can await `confirmDeletion`.
 * An AlertDialog rather than `Dialog`: no close button or outside-click dismiss, and no auto-focus ring.
 */
export function DeletionPromptHost() {
  const { isOpen, prompt } = useDeletionPromptStore();
  const text = useText(COMMON_TEXT);
  return (
    <AlertDialog.Root open={isOpen} onOpenChange={open => !open && settlePrompt(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <AlertDialog.Content
          onOpenAutoFocus={event => event.preventDefault()}
          onCloseAutoFocus={event => event.preventDefault()}
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex flex-col items-center rounded-t-panel bg-surface px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-7 text-center shadow-float outline-none',
            'data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in',
            'sm:inset-auto sm:left-1/2 sm:top-1/2 sm:w-[calc(100%-2rem)] sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-modal sm:p-7',
            'sm:data-[state=closed]:animate-modal-out sm:data-[state=open]:animate-modal-in',
          )}
        >
          <div className="flex size-14 items-center justify-center rounded-full bg-danger-soft text-danger">
            <Trash2 className="size-6" strokeWidth={2} />
          </div>
          <AlertDialog.Title className="mt-4 text-headline font-semibold text-fg">{prompt.title}</AlertDialog.Title>
          {prompt.description
            ? <AlertDialog.Description className="mt-1.5 text-subhead text-fg-muted">{prompt.description}</AlertDialog.Description>
            : <AlertDialog.Description className="sr-only">{prompt.title}</AlertDialog.Description>}
          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            <AlertDialog.Cancel className={buttonStyle({ variant: 'secondary' })}>{text.cancel}</AlertDialog.Cancel>
            <AlertDialog.Action className={buttonStyle({ variant: 'dangerSolid' })} onClick={() => settlePrompt(true)}>{text.delete}</AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
