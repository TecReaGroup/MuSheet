import { LockKeyhole } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { LoginRedirectState } from '@/feature/auth/require-session';
import { useSession } from '@/feature/auth/session-api';
import { LocaleMenu } from '@/feature/preference/locale-menu';
import { useText } from '@/shared/i18n/text';
import { Wordmark } from '@/shared/ui/logo';
import { PageGutter } from '@/shared/ui/page-gutter';
import { PageHeader } from '@/shared/ui/page-header';
import { LoginForm } from './login-form';
import { LOGIN_TEXT } from './login-text';

export function LoginPage() {
  const session = useSession();
  const navigate = useNavigate();
  const redirectTo = (useLocation().state as LoginRedirectState | null)?.from ?? '/';
  const text = useText(LOGIN_TEXT);

  if (session.data) return <Navigate to={redirectTo} replace />;

  return (
    <main className="flex min-h-app flex-col bg-stone-100 dark:bg-canvas">
      <PageGutter>
        <PageHeader title={<Wordmark />} actions={<LocaleMenu />} />
      </PageGutter>

      <section className="flex flex-1 items-center justify-center px-5 pb-20">
        <div className="w-full max-w-100 rounded-sheet border border-border bg-surface p-8 shadow-subtle dark:shadow-none">
          <div className="flex flex-col items-start text-left">
            <div className="flex size-11 items-center justify-center rounded-card bg-score-soft text-score">
              <LockKeyhole className="size-5" />
            </div>
            <h1 className="mt-6 text-title font-semibold tracking-tight text-fg">{text.title}</h1>
            <p className="mt-2 text-subhead leading-relaxed text-fg-quiet">{text.subtitle}</p>
          </div>
          <LoginForm onLoggedIn={() => navigate(redirectTo, { replace: true })} />
        </div>
      </section>
    </main>
  );
}
