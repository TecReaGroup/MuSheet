import type { SVGProps } from 'react';

// Lucide ships no brand glyphs; these are simplified filled marks on its 24px grid.

export function AndroidIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em" {...props}>
      <path fillRule="evenodd" d="M4.5 17a7.5 7.5 0 0 1 15 0ZM8 13.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0ZM14 13.5a1 1 0 1 0 2 0a1 1 0 1 0-2 0Z" />
      <path d="M7.4 7.2 9 10M16.6 7.2 15 10" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
    </svg>
  );
}

export function AppleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em" {...props}>
      <path d="M12 7.6c-1.2-.9-2.6-1.3-4-1C5.7 7.1 4.6 9.4 4.9 12.1c.4 3.6 2.7 7.9 5 7.9.9 0 1.4-.5 2.1-.5s1.3.5 2.2.5c2 0 3.6-3 4.3-5.2-1.6-.7-2.6-2.2-2.5-4 .1-1.4.8-2.5 1.9-3.2-.9-1.1-2.2-1.7-3.6-1.7-1 0-1.7.4-2.3.7Z" />
      <path d="M12.2 6.3c-.1-1.9 1.3-3.6 3.2-3.8.2 1.9-1.3 3.7-3.2 3.8Z" />
    </svg>
  );
}

export function WindowsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em" {...props}>
      <path d="M3 5.6 10.5 4.5v7H3ZM11.5 4.4 21 3v8.5h-9.5ZM3 12.5h7.5v7L3 18.4ZM11.5 12.5H21V21l-9.5-1.4Z" />
    </svg>
  );
}
