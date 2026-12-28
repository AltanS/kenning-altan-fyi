import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { languageName } from '../text/language-name';
import { Pill } from '../ui/pill';

/** Which language the page is about. It is changed once for the whole app, and not here. */
export function LanguagePill({ lang }: { lang: Lang }) {
  const { t, i18n } = useTranslation('practice');
  return (
    <Pill tone="target" icon={Languages} className="px-3 py-1 text-sm">
      {t('activeLang', { language: languageName(lang, i18n.language) })}
    </Pill>
  );
}
