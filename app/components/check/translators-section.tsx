import { useTranslation } from 'react-i18next';

import { SettingsRow, SettingsSection } from '#app/components/settings/row';
import type { PairRow } from './engines';
import { useLabels } from './labels';
import { isSameDirection, type Direction } from './pairs';
import type { Read } from './use-device-facts';

function PairLine({ row, isReaders }: { row: PairRow; isReaders: boolean }) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  const isThroughEnglish = row.translator === 'bergamot' && row.from !== 'en' && row.to !== 'en';
  const pack = row.packBytes === null ? t(`pack.${row.pack}`) : t('pack.missingSize', { size: labels.size(row.packBytes) });
  const name = labels.pair(row);
  return (
    <SettingsRow
      label={isReaders ? <span className="font-semibold">{t('pairs.yours', { pair: name })}</span> : name}
      hint={
        <>
          <p className="text-foreground">{t(`translator.${row.translator ?? 'none'}`)}</p>
          <p>{t(`reason.${row.reason}`)}</p>
          {isThroughEnglish && <p>{t('pairs.throughEnglish')}</p>}
          <p>{pack}</p>
        </>
      }
    />
  );
}

export function TranslatorsSection({ pair, pairs }: { pair: Direction | null; pairs: Read<PairRow[]> }) {
  const { t } = useTranslation('check');
  if (pairs === undefined || pairs === null || pair === null) {
    return (
      <SettingsSection id="translators" title={t('pairs.title')}>
        <p className="py-3 text-sm" aria-busy={pairs !== null}>
          {pairs === null ? t('unreadable') : t('reading')}
        </p>
      </SettingsSection>
    );
  }
  const reverse = { from: pair.to, to: pair.from };
  const isReaders = (row: PairRow): boolean => isSameDirection(row, pair) || isSameDirection(row, reverse);
  const own = pairs.filter(isReaders).toSorted((one) => (isSameDirection(one, pair) ? -1 : 1));
  return (
    <SettingsSection id="translators" title={t('pairs.title')}>
      {own.map((row) => (
        <PairLine key={`${row.from}-${row.to}`} row={row} isReaders={isSameDirection(row, pair)} />
      ))}
      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-brand-ink">{t('pairs.others')}</summary>
        {pairs
          .filter((row) => !isReaders(row))
          .map((row) => (
            <PairLine key={`${row.from}-${row.to}`} row={row} isReaders={false} />
          ))}
      </details>
    </SettingsSection>
  );
}
