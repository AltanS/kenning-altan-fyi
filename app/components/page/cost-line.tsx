import { useTranslation } from 'react-i18next';

import { usePackCost, useSizeText } from '#app/components/page/use-pack-cost';
import type { EngineStatus } from '#app/lib/ai/contracts';
import type { Direction } from '#app/lib/page/pair';

export interface CostLineProps {
  id: string;
  direction: Direction;
  /** null while the next tap downloads nothing. */
  cost: EngineStatus | null;
}

/** What the next tap downloads. It stands above the button, so nobody pays before they have read it. */
export function CostLine({ id, direction, cost }: CostLineProps) {
  const { t } = useTranslation('translate');
  const costOf = usePackCost(direction);
  const sizeOf = useSizeText();
  const { bytes, bytesReverse, reason } = cost ?? {};
  return (
    <p id={id} className="min-w-0 flex-1 text-xs text-muted-foreground">
      {cost !== null && costOf(bytes)}
      {bytesReverse !== undefined && <> {t('reverseCost', { size: sizeOf(bytesReverse) })}</>}
      {reason === 'metered' && <strong className="mt-1 block font-medium text-foreground">{t('metered')}</strong>}
    </p>
  );
}
