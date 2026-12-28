import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

import { StatusPill } from '#app/components/page/status-pill';
import { SettingsGroup, SettingsRow, SettingsSection } from '#app/components/settings/row';
import type { Capability } from '#app/lib/ai/contracts';
import { useLabels } from './labels';
import type { Read, StorageFacts, VoiceFacts } from './use-device-facts';

function Unread({ value }: { value: null | undefined }) {
  const { t } = useTranslation('check');
  return (
    <p className="py-4 text-sm text-muted-foreground" aria-busy={value === undefined}>
      {value === null ? t('unreadable') : t('reading')}
    </p>
  );
}

export function ModelSection({ capability }: { capability: Read<Capability> }) {
  const { t } = useTranslation('check');
  const canRun = capability?.tier === 'c' || capability?.tier === 'd';
  return (
    <SettingsSection id="model" title={t('model.title')}>
      <SettingsGroup>
        {capability === undefined || capability === null ?
          <Unread value={capability} />
        : <SettingsRow label={t(canRun ? 'model.yes' : 'model.no')} hint={t(`model.why.${capability.reason}`)}>
            {canRun ?
              <StatusPill tone="ready">{t('pairs.state.ready')}</StatusPill>
            : <StatusPill tone="problem" icon={X}>
                {t('pairs.state.none')}
              </StatusPill>
            }
          </SettingsRow>
        }
      </SettingsGroup>
    </SettingsSection>
  );
}

function Value({ text }: { text: string }) {
  return <span className="text-sm font-medium tabular-nums">{text}</span>;
}

export function StorageSection({ storage }: { storage: Read<StorageFacts> }) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  const size = (bytes: number | null): string => (bytes === null ? t('unknown') : labels.size(bytes));
  if (storage === undefined || storage === null) {
    return (
      <SettingsSection id="storage" title={t('storage.title')}>
        <SettingsGroup>
          <Unread value={storage} />
        </SettingsGroup>
      </SettingsSection>
    );
  }
  const permanent = storage.persisted === null ? 'unknown' : storage.persisted ? 'yes' : 'no';
  return (
    <SettingsSection id="storage" title={t('storage.title')}>
      <SettingsGroup>
        <SettingsRow label={t('storage.used')} hint={<span className="tabular-nums">{t('storage.packs', { size: labels.size(storage.packBytes) })}</span>}>
          <Value text={size(storage.usedBytes)} />
        </SettingsRow>
        <SettingsRow label={t('storage.free')} hint={t('storage.freeHint')}>
          <Value text={size(storage.freeBytes)} />
        </SettingsRow>
        <SettingsRow label={t('storage.permanent')} hint={t(`storage.kept.${permanent}`)}>
          <Value text={t(`storage.answer.${permanent}`)} />
        </SettingsRow>
      </SettingsGroup>
    </SettingsSection>
  );
}

export function VoicesSection({ voices }: { voices: Read<VoiceFacts[]> }) {
  const { t } = useTranslation('check');
  const labels = useLabels();
  return (
    <SettingsSection id="voices" title={t('voices.title')} hint={t('voices.body')}>
      <SettingsGroup>
        {voices === undefined || voices === null ?
          <Unread value={voices} />
        : voices.map(({ lang, names }) => (
            <SettingsRow key={lang} label={labels.language(lang)} hint={names.length === 0 ? t('voices.none') : names.slice(0, 3).join(', ')}>
              <Value text={labels.number(names.length)} />
            </SettingsRow>
          ))
        }
      </SettingsGroup>
    </SettingsSection>
  );
}
