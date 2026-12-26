import { useTranslation } from 'react-i18next';

import { usePairName } from '#app/components/page/use-pair-name';
import type { Direction } from '#app/lib/page/pair';
import { megabytes } from '#app/lib/page/sizes';

/** "20 MB" */
export function useSizeText(): (bytes: number) => string {
  const { t, i18n } = useTranslation('common');
  return (bytes) => t('common.mb', { n: megabytes(bytes, i18n.language) });
}

/** "Turkish to English is 20 MB, once." The browser's own engine names no size, and then the text says so. */
export function usePackCost(direction: Direction): (bytes: number | undefined) => string {
  const { t } = useTranslation('translate');
  const pair = usePairName(direction);
  const size = useSizeText();
  return (bytes) =>
    bytes === undefined ? t('firstCostUnknown', { pair }) : t('firstCost', { pair, size: size(bytes) });
}
