import { Outlet, useLocation } from 'react-router';
import { cn } from '../lib/class-name';

/**
 * Route outlet that fades each page in on navigation.
 * Keyed by pathname only, so search-param changes (tabs, queries) keep the page mounted.
 */
export function PageOutlet({ className }: { className?: string }) {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className={cn('animate-page-in', className)}>
      <Outlet />
    </div>
  );
}
