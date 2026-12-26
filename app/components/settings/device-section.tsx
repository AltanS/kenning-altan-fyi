import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { DeviceDictionaryCard } from '#app/components/personal/device-dictionary-card';
import { Button } from '#app/components/ui/button';
import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { Packs } from '#app/lib/packs/manifest';
import { useLive, useStore } from '#app/lib/store/use-live';
import { useStorageFacts, type ReadStorage } from './device-facts';
import { PackRows } from './pack-rows';
import { sizeText, type ReaderLanguages } from './packs-model';
import { languageProfile, personProfile } from './profile-model';
import { SettingsRow, SettingsSection } from './row';

/** The imported dictionary keeps its own card. It opens under its row, so the section stays short. */
function DictionaryRow() {
  const { t } = useTranslation('settings');
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <SettingsRow label={t('dictionary')} hint={t('dictionaryHint')}>
        <Button type="button" variant="outline" className="min-h-11" aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
          {isOpen ? t('common:common.close') : t('addFile')}
        </Button>
      </SettingsRow>
      {isOpen && (
        <div className="py-3">
          <DeviceDictionaryCard />
        </div>
      )}
    </>
  );
}

function StorageRow({ readStorage }: { readStorage: ReadStorage }) {
  const { t, i18n } = useTranslation('settings');
  const facts = useStorageFacts(readStorage);
  if (facts === null) return null;
  const used = facts.usedBytes === null ? null : sizeText(facts.usedBytes, i18n.language);
  const hint = facts.persisted === null ? t('storageUnknown') : t(facts.persisted ? 'storageKept' : 'storageMayGo');
  return (
    <SettingsRow label={t('storage')} hint={hint}>
      {used !== null && <span className="text-sm tabular-nums">{t('used', { used: t(`common:${used.key}`, { n: used.n }) })}</span>}
    </SettingsRow>
  );
}

/** null while the profile loads. */
function useReaderLanguages(): ReaderLanguages | null {
  const { i18n } = useTranslation('settings');
  const store = useStore();
  const rows = useLive(
    useCallback(() => store.rows.profile.list(), [store]),
    null,
  );
  if (rows === null) return null;
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const learning = personProfile(rows, uiLanguage).activeLang;
  return { learning, own: learning === null ? uiLanguage : languageProfile(rows, learning, uiLanguage).glossLang };
}

export function DeviceSection({ packs, readStorage }: { packs: Packs | null; readStorage: ReadStorage }) {
  const { t } = useTranslation(['settings', 'check']);
  const reader = useReaderLanguages();
  return (
    <SettingsSection id="device" title={t('device')}>
      <p className="mt-1 text-sm text-muted-foreground">{t('deviceBody')}</p>
      {packs === null || reader === null ? <div className="min-h-14" aria-busy="true" /> : <PackRows packs={packs} reader={reader} />}
      <DictionaryRow />
      <StorageRow readStorage={readStorage} />
      <SettingsRow label={t('check:title')} hint={t('check:intro')}>
        <Button asChild variant="outline" className="min-h-11">
          <Link to="/check">{t('openCheck')}</Link>
        </Button>
      </SettingsRow>
    </SettingsSection>
  );
}
