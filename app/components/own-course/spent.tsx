/** What a question or a no has cost: it is always very little, and said only when that is true. */
import { useTranslation } from 'react-i18next';

import type { RunView } from '#app/lib/own-course/worker/protocol';

export function SpentLittle({ run }: { run: Pick<RunView, 'spentUsd' | 'isFree'> }) {
  const { t } = useTranslation('own');
  if (run.isFree || run.spentUsd >= 0.01) return null;
  return <p className="mt-3 text-xs text-muted-foreground">{t('spentLittle')}</p>;
}
