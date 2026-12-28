import { useTranslation } from 'react-i18next';
import { Check, ChevronRight } from 'lucide-react';

import { SettingsGroup, SettingsRow, SettingsSection } from '#app/components/settings/row';
import { isInstalled } from './choice';
import type { PairRow } from './engines';
import { useLabels } from './labels';
import { isSameDirection, type Direction } from './pairs';
import type { Read } from './use-device-facts';

/** One word for the eye that goes down the list. The sentences under the name say why. */
function PairState({ row }: { row: PairRow }) {
  const { t } = useTranslation('check');
  if (row.translator === null) return <span className="text-sm text-muted-foreground">{t('pairs.state.none')}</span>;
  if (!isInstalled(row)) return <span className="text-sm text-muted-foreground">{t('pairs.state.get')}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium">
      <Check aria-hidden="true" className="size-4 text-success" />
      {t('pairs.state.ready')}
    </span>
  );
}

function PairLine({ row, isReaders }: { row: PairRow; isReaders: boolean }) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  const isThroughEnglish = row.translator === 'bergamot' && row.from !== 'en' && row.to !== 'en';
  const pack = row.packBytes === null ? t(`pack.${row.pack}`) : t('pack.missingSize', { size: labels.size(row.packBytes) });
  const name = labels.pair(row);
  const why = [t(`reason.${row.reason}`), ...(isThroughEnglish ? [t('pairs.throughEnglish')] : []), pack].join(' ');
  return (
    <SettingsRow
      label={isReaders ? <span className="font-medium">{t('pairs.yours', { pair: name })}</span> : name}
      hint={
        <>
          <p className="text-foreground">{t(`translator.${row.translator ?? 'none'}`)}</p>
          <p className="mt-0.5 tabular-nums">{why}</p>
        </>
      }
    >
      <PairState row={row} />
    </SettingsRow>
  );
}

export function TranslatorsSection({ pair, pairs }: { pair: Direction | null; pairs: Read<PairRow[]> }) {
  const { t } = useTranslation('check');
  if (pairs === undefined || pairs === null || pair === null) {
    return (
      <SettingsSection id="translators" title={t('pairs.title')}>
        <SettingsGroup>
          <p className="py-4 text-sm text-muted-foreground" aria-busy={pairs !== null}>
            {pairs === null ? t('unreadable') : t('reading')}
          </p>
        </SettingsGroup>
      </SettingsSection>
    );
  }
  const reverse = { from: pair.to, to: pair.from };
  const isReaders = (row: PairRow): boolean => isSameDirection(row, pair) || isSameDirection(row, reverse);
  const own = pairs.filter(isReaders).toSorted((one) => (isSameDirection(one, pair) ? -1 : 1));
  return (
    <SettingsSection id="translators" title={t('pairs.title')}>
      <SettingsGroup>
        {own.map((row) => (
          <PairLine key={`${row.from}-${row.to}`} row={row} isReaders={isSameDirection(row, pair)} />
        ))}
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-sm text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
            {t('pairs.others')}
          </summary>
          <div className="border-t">
            {pairs
              .filter((row) => !isReaders(row))
              .map((row) => (
                <PairLine key={`${row.from}-${row.to}`} row={row} isReaders={false} />
              ))}
          </div>
        </details>
      </SettingsGroup>
    </SettingsSection>
  );
}
