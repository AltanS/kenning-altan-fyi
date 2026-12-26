/** What a question or a no has cost: it is always very little, and said only when that is true. */
import { useTranslation } from 'react-i18next';


export function SpentLittle({ spentUsd }: { spentUsd: number }) {
  const { t } = useTranslation('own');
  if (spentUsd >= 0.01) return null;
  return <p className="mt-3 text-xs text-muted-foreground">{t('spentLittle')}</p>;
}
