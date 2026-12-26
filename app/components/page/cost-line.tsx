import { useTranslation } from 'react-i18next';

import { usePairName } from '#app/components/page/use-pair-name';
import type { EngineStatus } from '#app/lib/ai/contracts';
import type { Direction } from '#app/lib/page/pair';
import { megabytes } from '#app/lib/page/sizes';

export interface CostLineProps {
  id: string;
  direction: Direction;
  /** null while the next tap downloads nothing. */
  cost: EngineStatus | null;
}

/** What the next tap downloads. It stands above the button, so nobody pays before they have read it. */
export function CostLine({ id, direction, cost }: CostLineProps) {
  const { t, i18n } = useTranslation(['translate', 'common']);
  const pair = usePairName(direction);
  const size = (bytes: number): string => t('common:common.mb', { n: megabytes(bytes, i18n.language) });
  const { bytes, bytesReverse, reason } = cost ?? {};
  return (
    <p id={id} className="min-w-0 flex-1 text-xs text-muted-foreground">
      {cost !== null &&
        (bytes === undefined ? t('firstCostUnknown', { pair }) : t('firstCost', { pair, size: size(bytes) }))}
      {bytesReverse !== undefined && <> {t('reverseCost', { size: size(bytesReverse) })}</>}
      {reason === 'metered' && <strong className="mt-1 block font-medium text-foreground">{t('metered')}</strong>}
    </p>
  );
}
