import { useTranslation } from 'react-i18next';

import { CopyTextButton } from '#app/components/copy-text-button';
import { SettingsSection } from '#app/components/settings/row';
import { BUILD, formatBuildLabel } from '#app/lib/build-info';
import { reportText, type ReportFacts } from './report';
import type { DeviceFacts } from './use-device-facts';
import type { TestRun } from './use-test-run';

function testFacts(run: TestRun | null): ReportFacts['test'] {
  if (run === null) return null;
  const { from, to, readyMs, sentences, failure, browserRefused } = run;
  const offer = sentences.find((sentence) => sentence.offer !== null)?.offer ?? null;
  return { from, to, readyMs, failure, browserRefused, offer, times: sentences.map(({ ms }) => ms), engines: sentences.map(({ engine }) => engine) };
}

export function ReportSection({ facts, run }: { facts: DeviceFacts; run: TestRun | null }) {
  const { t } = useTranslation('check');
  const { browser, capability, storage, voices, pairs } = facts;
  // Empty until everything is read, and an empty text disables the button.
  const isRead = browser && capability !== undefined && storage !== undefined && voices !== undefined && pairs !== undefined;
  const text =
    isRead ?
      reportText({
        build: formatBuildLabel(BUILD),
        browser,
        capability,
        usedBytes: storage?.usedBytes ?? null,
        packBytes: storage?.packBytes ?? null,
        persisted: storage?.persisted ?? null,
        voiceCounts: (voices ?? []).map(({ lang, names }) => ({ lang, count: names.length })),
        pairs: pairs ?? [],
        test: testFacts(run),
      })
    : '';
  return (
    <SettingsSection id="report" title={t('report.title')} hint={t('report.body')}>
      <div className="mt-3">
        <CopyTextButton
          text={text}
          variant="outline"
          label={t('report.copy')}
          copiedLabel={t('report.copied')}
          successMessage={t('report.copied')}
          errorMessage={t('report.failed')}
        >
          {t('report.copy')}
        </CopyTextButton>
      </div>
    </SettingsSection>
  );
}
