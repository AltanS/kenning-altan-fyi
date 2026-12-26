import type { ReactNode } from 'react';
import { Outlet, isRouteErrorResponse, useRouteError } from 'react-router';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import PublicWrapper from '#app/components/public-wrapper';

export default function PublicLayout() {
  return <Outlet />;
}

/** One sentence and the way back, in the language of the page. */
function Notice({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useTranslation('legal');
  return (
    <PublicWrapper>
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4 text-center">
        <h1 className="font-display text-3xl font-semibold text-foreground">{title}</h1>
        {children}
        <Link
          to="/"
          className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90"
        >
          {t('error.back')}
        </Link>
      </div>
    </PublicWrapper>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const { t } = useTranslation('legal');

  if (isRouteErrorResponse(error) && error.status === 404) {
    return (
      <Notice title={t('error.notFoundTitle')}>
        <p className="text-lg text-muted-foreground">{t('error.notFoundBody')}</p>
      </Notice>
    );
  }

  return (
    <Notice title={t('error.failedTitle')}>
      <p className="text-muted-foreground">{t('error.failedBody')}</p>
      {import.meta.env.DEV && error instanceof Error && (
        <pre className="max-w-full overflow-auto rounded bg-muted p-4 text-left text-sm">{error.message}</pre>
      )}
    </Notice>
  );
}
