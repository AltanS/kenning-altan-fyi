import { useTranslation } from 'react-i18next';

import { languageName } from '#app/lib/dictionary/languages';
import type { Direction } from '#app/lib/page/pair';

/** "German to Turkish", in the language of the interface. */
export function usePairName({ from, to }: Direction): string {
  const { t, i18n } = useTranslation('common');
  return t('common.languages', { from: languageName(from, i18n.language), to: languageName(to, i18n.language) });
}
