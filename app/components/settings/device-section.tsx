import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DeviceDictionaryCard } from '#app/components/personal/device-dictionary-card';
import { Button } from '#app/components/ui/button';
import type { Packs } from '#app/lib/packs/manifest';
import { useStorageFacts, type ReadStorage } from './device-facts';
import { PackRows } from './pack-rows';
import { sizeText } from './packs-model';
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

export function DeviceSection({ packs, readStorage }: { packs: Packs | null; readStorage: ReadStorage }) {
  const { t } = useTranslation('settings');
  return (
    <SettingsSection id="device" title={t('device')}>
      <p className="mt-1 text-sm text-muted-foreground">{t('deviceBody')}</p>
      {packs === null ? <p className="border-b py-3 text-sm">{t('packsUnavailable')}</p> : <PackRows packs={packs} />}
      <DictionaryRow />
      <StorageRow readStorage={readStorage} />
    </SettingsSection>
  );
}
