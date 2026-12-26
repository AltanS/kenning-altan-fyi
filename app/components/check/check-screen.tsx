import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import { useLive, useStore } from '#app/lib/store/use-live';
import { ModelSection, StorageSection, VoicesSection } from './device-sections';
import { readerPair, type Direction } from './pairs';
import { ReportSection } from './report-section';
import { TestSection } from './test-section';
import { TranslatorsSection } from './translators-section';
import { useDeviceFacts } from './use-device-facts';
import { useTestRun } from './use-test-run';

/** null until the profile rows of the device are read. */
function useReaderPair(): Direction | null {
  const { i18n } = useTranslation('check');
  const store = useStore();
  const rows = useLive(
    useCallback(() => store.rows.profile.list(), [store]),
    null,
  );
  if (rows === null) return null;
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  // The cookie is only read once the rows are there, which is after the mount.
  return readerPair({ rows, uiLanguage, cookie: document.cookie });
}

export function CheckScreen() {
  const { t } = useTranslation('check');
  const [version, setVersion] = useState(0);
  const facts = useDeviceFacts(version);
  const { run, start } = useTestRun(useCallback(() => setVersion((shown) => shown + 1), []));
  const pair = useReaderPair();

  return (
    <div className="mx-auto w-full max-w-2xl">
      <p className="mb-4 text-sm text-muted-foreground">{t('intro')}</p>
      <TestSection pair={pair} pairs={facts.pairs} run={run} onStart={start} />
      <TranslatorsSection pair={pair} pairs={facts.pairs} />
      <ModelSection capability={facts.capability} />
      <StorageSection storage={facts.storage} />
      <VoicesSection voices={facts.voices} />
      <ReportSection facts={facts} run={run} />
    </div>
  );
}
