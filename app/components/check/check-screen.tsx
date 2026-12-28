import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import { useProfileRows } from '#app/components/settings/use-profile-rows';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { Pair } from '#app/lib/page/pair';
import { ModelSection, StorageSection, VoicesSection } from './device-sections';
import { readerPair, type Direction } from './pairs';
import { ReportSection } from './report-section';
import { TestSection } from './test-section';
import { TranslatorsSection } from './translators-section';
import { useDeviceFacts } from './use-device-facts';
import { useTestRun } from './use-test-run';

/** null until the rows and the pair of the device are read. */
function useReaderPair(): Direction | null {
  const { i18n } = useTranslation('check');
  const rows = useProfileRows();
  const kept = useTranslatorPair();
  if (rows === null || kept === null) return null;
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  return readerPair({ rows, uiLanguage, translator: kept.pair });
}

/** What the translator was last set to. null until the first read. */
function useTranslatorPair(): { pair: Pair | null } | null {
  const store = useStore();
  return useLive(
    useCallback(async () => {
      const [from, to] = await Promise.all([store.kv.get('sourceLanguage'), store.kv.get('targetLanguage')]);
      return { pair: from === undefined || to === undefined ? null : { from, to } };
    }, [store]),
    null,
  );
}

export function CheckScreen() {
  const { t } = useTranslation('check');
  const [version, setVersion] = useState(0);
  const facts = useDeviceFacts(version);
  const { run, start } = useTestRun(useCallback(() => setVersion((shown) => shown + 1), []));
  const pair = useReaderPair();

  return (
    <div className="mx-auto w-full max-w-5xl pb-6">
      <p className="mb-5 text-sm text-muted-foreground">{t('intro')}</p>
      <div className="grid grid-cols-1 gap-x-6 gap-y-8 lg:grid-cols-2 lg:items-start">
        <TestSection pair={pair} pairs={facts.pairs} run={run} onStart={start} />
        <TranslatorsSection pair={pair} pairs={facts.pairs} />
        <ModelSection capability={facts.capability} />
        <StorageSection storage={facts.storage} />
        <VoicesSection voices={facts.voices} />
        <ReportSection facts={facts} run={run} />
      </div>
    </div>
  );
}
