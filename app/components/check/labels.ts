/** Names and sizes in the language of the page. */
import { useTranslation } from 'react-i18next';

import { sizeText } from '#app/components/settings/packs-model';
import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { Lang } from '#app/lib/lang';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import type { Direction } from './pairs';

export function useLabels() {
  const { t, i18n } = useTranslation('check');
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const language = (code: Lang): string => localizedLanguageName({ code, uiLanguage });
  return {
    language,
    pair: ({ from, to }: Direction): string => t('common:common.languages', { from: language(from), to: language(to) }),
    size: (bytes: number): string => {
      const { key, n } = sizeText(bytes, i18n.language);
      return t(`common:${key}`, { n });
    },
    number: (value: number, digits = 0): string => new Intl.NumberFormat(uiLanguage, { maximumFractionDigits: digits }).format(value),
  };
}
