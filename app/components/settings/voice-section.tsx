import { useTranslation } from 'react-i18next';

import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { Lang } from '#app/lib/lang';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { activeLangOf } from '#app/lib/tutor/own-words/active-lang';
import { useLocalVoice, type Voices } from './device-facts';
import { SettingsGroup, SettingsRow, SettingsSection } from './row';
import { useProfileRows } from './use-profile-rows';

function VoiceLine({ lang, voices }: { lang: Lang; voices: Voices | null }) {
  const { t, i18n } = useTranslation('settings');
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const voice = useLocalVoice({ voices, lang });
  const language = localizedLanguageName({ code: lang, uiLanguage });
  if (voice === null) return <SettingsRow label={language} hint={t('voiceNone', { language })} />;
  // The room of the name, until the browser has said its voices.
  return (
    <SettingsRow label={language} hint={t('voiceHint')}>
      {voice !== undefined && <span className="text-sm wrap-anywhere">{voice}</span>}
    </SettingsRow>
  );
}

/** The voice of the learned language. Before there is one, the section says nothing. */
export function VoiceSection({ voices }: { voices: Voices | null }) {
  const { t } = useTranslation('settings');
  const rows = useProfileRows();
  const lang = rows === null ? null : activeLangOf(rows);
  if (lang === null) return null;
  return (
    <SettingsSection id="voice" title={t('voice')}>
      <SettingsGroup>
        <VoiceLine key={lang} lang={lang} voices={voices} />
      </SettingsGroup>
    </SettingsSection>
  );
}
