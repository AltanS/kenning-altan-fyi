import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { SettingsSection } from './row';

const LINK = 'inline-flex min-h-11 items-center underline underline-offset-4';

/** The imprint, privacy policy, terms and the sources. Settings is the one place that links them. */
export function AboutSection() {
  const { t } = useTranslation('legal');
  return (
    <SettingsSection id="sources" title={t('links.title')}>
      <p className="mt-2 text-sm text-muted-foreground">{t('links.body')}</p>
      <ul className="mt-2 flex flex-wrap gap-x-6 text-sm">
        <li>
          <Link to="/legal/imprint" className={LINK}>
            {t('links.imprint')}
          </Link>
        </li>
        <li>
          <Link to="/legal/privacy" className={LINK}>
            {t('links.privacy')}
          </Link>
        </li>
        <li>
          <Link to="/legal/terms" className={LINK}>
            {t('links.terms')}
          </Link>
        </li>
        <li>
          <Link to="/attribution" className={LINK}>
            {t('common:nav.sources')}
          </Link>
        </li>
      </ul>
    </SettingsSection>
  );
}
