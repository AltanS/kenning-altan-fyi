import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { runWrite } from '#app/components/notebook/undo-toast';
import { DEFAULT_LANGUAGE, isLanguageCode, LANGUAGE_LABELS, selectLanguage, SUPPORTED_LANGUAGES } from '#app/i18n/language-prefs';
import { EXPLAIN_LANGS, LANGS } from '#app/lib/lang';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { Size } from '#app/lib/tutor/types';
import { glossChoices, readerProfile } from './profile-model';
import { SelectRow, SettingsGroup, SettingsSection, SwitchRow } from './row';
import { useProfileRows } from './use-profile-rows';

const SIZES = ['short', 'normal', 'long'] as const satisfies readonly Size[];

/** The languages and the practice choices. Both live in the profile rows of the device. */
export function LanguagesSection() {
  const { t, i18n } = useTranslation('settings');
  const store = useStore();
  const rows = useProfileRows();
  // Kept as "off", so that a device that never chose shows the strip.
  const stripOff = useLive(
    useCallback(async () => (await store.kv.get('stripOff')) ?? false, [store]),
    null,
  );
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;

  if (rows === null) {
    // The room of the rows that every reader has, so that less of the page moves when they arrive.
    return (
      <>
        <SettingsSection id="lang" title={t('languages')}>
          <SettingsGroup>
            <div className="min-h-52" aria-busy="true" />
          </SettingsGroup>
        </SettingsSection>
        <SettingsSection id="practice" title={t('practice')}>
          <SettingsGroup>
            <div className="min-h-30" aria-busy="true" />
          </SettingsGroup>
        </SettingsSection>
      </>
    );
  }

  const { person, lang, profile } = readerProfile({ ...rows, uiLanguage });
  const nameOf = (code: (typeof LANGS)[number]) => localizedLanguageName({ code, uiLanguage });
  const save = (row: Parameters<typeof store.rows.profile.put>[0]) => void runWrite(async () => void (await store.rows.profile.put(row)), t('writeFailed'));
  const savePerson = (change: Partial<typeof person>) => save({ id: 'me', kind: 'person', activeLang: person.activeLang, explainIn: person.explainIn, lookupsIn: person.lookupsIn, ...change });
  const saveLanguage = (change: Partial<NonNullable<typeof profile>>) => {
    if (profile === null) return;
    save({ id: profile.id, kind: 'language', glossLang: profile.glossLang, size: profile.size, source: profile.source, startUnit: profile.startUnit, ...change });
  };

  return (
    <>
      <SettingsSection id="lang" title={t('languages')}>
        <SettingsGroup>
          <SelectRow
            label={t('appLanguage')}
            value={uiLanguage}
            options={SUPPORTED_LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_LABELS[code] }))}
            onChange={selectLanguage}
          />
          <SelectRow
            label={t('learning')}
            value={lang}
            placeholder={t('choose')}
            options={LANGS.map((code) => ({ value: code, label: nameOf(code) }))}
            onChange={(activeLang) => savePerson({ activeLang })}
          />
          {profile !== null && (
            <SelectRow
              label={t('meaningsIn')}
              hint={t('meaningsHint')}
              value={profile.glossLang}
              options={glossChoices(profile.id).map((code) => ({ value: code, label: nameOf(code) }))}
              onChange={(glossLang) => saveLanguage({ glossLang })}
            />
          )}
          <SelectRow
            label={t('rulesIn')}
            value={person.explainIn}
            options={EXPLAIN_LANGS.map((code) => ({ value: code, label: nameOf(code) }))}
            onChange={(explainIn) => savePerson({ explainIn })}
          />
        </SettingsGroup>
      </SettingsSection>
      <SettingsSection id="practice" title={t('practice')}>
        <SettingsGroup>
          {profile !== null && (
            <SelectRow
              label={t('sizeLabel')}
              hint={t('sizeHint')}
              value={profile.size}
              options={SIZES.map((size) => ({ value: size, label: t(`size.${size}`) }))}
              onChange={(size) => saveLanguage({ size })}
            />
          )}
          <SwitchRow label={t('lookupsIn')} hint={t('lookupsInHint')} checked={person.lookupsIn} onChange={(lookupsIn) => savePerson({ lookupsIn })} />
          {stripOff !== null && (
            <SwitchRow label={t('stripOnPage')} checked={!stripOff} onChange={(isShown) => void runWrite(() => store.kv.set('stripOff', !isShown), t('writeFailed'))} />
          )}
        </SettingsGroup>
      </SettingsSection>
    </>
  );
}
