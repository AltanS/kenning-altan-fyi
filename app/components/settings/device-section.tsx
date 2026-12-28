import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { DeviceDictionaryCard } from '#app/components/personal/device-dictionary-card';
import { Button } from '#app/components/ui/button';
import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { Packs } from '#app/lib/packs/manifest';
import { useStorageFacts, type ReadStorage } from './device-facts';
import { PackRows, PacksPlace } from './pack-rows';
import { sizeText, type ReaderLanguages } from './packs-model';
import { readerProfile } from './profile-model';
import { SettingsGroup, SettingsRow, SettingsSection } from './row';
import { useProfileRows } from './use-profile-rows';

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
        <div className="py-4">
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

/** While the profile loads, a reader who learns nothing yet. */
function useReaderLanguages(): ReaderLanguages & { isKnown: boolean } {
  const { i18n } = useTranslation('settings');
  const rows = useProfileRows();
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  if (rows === null) return { learning: null, own: uiLanguage, isKnown: false };
  const { lang, profile } = readerProfile({ ...rows, uiLanguage });
  return { learning: lang, own: profile?.glossLang ?? uiLanguage, isKnown: true };
}

export function DeviceSection({ packs, readStorage }: { packs: Packs | null; readStorage: ReadStorage }) {
  const { t } = useTranslation(['settings', 'check']);
  const reader = useReaderLanguages();
  return (
    <SettingsSection id="device" title={t('device')} hint={t('deviceBody')} className="lg:col-span-2">
      <SettingsGroup>
        {packs === null || !reader.isKnown ? <PacksPlace reader={reader} /> : <PackRows packs={packs} reader={reader} />}
        <DictionaryRow />
      </SettingsGroup>
      <SettingsGroup>
        <StorageRow readStorage={readStorage} />
        <SettingsRow label={t('check:title')} hint={t('check:intro')}>
          <Button asChild variant="outline" className="min-h-11">
            <Link to="/check">{t('openCheck')}</Link>
          </Button>
        </SettingsRow>
      </SettingsGroup>
    </SettingsSection>
  );
}
