import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';

/** Instead of the form, when nobody is signed in. */
export function AccountWays() {
  const { t } = useTranslation('shared');
  const { pathname } = useLocation();
  return (
    <div className="px-4 pb-6">
      <p className="text-sm">{t('shareAccount')}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button asChild className="h-11 px-5">
          <Link to="/sign-up">{t('shareAccountNew')}</Link>
        </Button>
        <Link to={`/sign-in?next=${encodeURIComponent(pathname)}`} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">
          {t('shareAccountIn')}
        </Link>
      </div>
    </div>
  );
}
