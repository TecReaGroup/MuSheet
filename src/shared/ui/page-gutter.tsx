import type { ReactNode } from 'react';
import { cn } from '../lib/class-name';

/** Centers page content at the shared max width with responsive side padding; the query container for content inside it. */
export function PageGutter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('@container mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-10', className)}>{children}</div>;
}
