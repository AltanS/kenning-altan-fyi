import { useTranslation } from 'react-i18next';

import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { Lang } from '#app/lib/lang';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { activeLangOf } from '#app/lib/tutor/own-words/active-lang';
import { useLocalVoice, type Voices } from './device-facts';
import { SettingsSection } from './row';
import { useProfileRows } from './use-profile-rows';

function VoiceLine({ lang, voices }: { lang: Lang; voices: Voices | null }) {
  const { t, i18n } = useTranslation('settings');
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const voice = useLocalVoice({ voices, lang });
  const language = localizedLanguageName({ code: lang, uiLanguage });
  if (voice === undefined) return <p className="mt-2 min-h-5 text-sm" />;
  return <p className="mt-2 text-sm">{voice === null ? t('voiceNone', { language }) : t('voiceBody', { language, voice })}</p>;
}

/** The voice of the learned language. Before there is one, the section says nothing. */
export function VoiceSection({ voices }: { voices: Voices | null }) {
  const { t } = useTranslation('settings');
  const rows = useProfileRows();
  const lang = rows === null ? null : activeLangOf(rows);
  if (lang === null) return null;
  return (
    <SettingsSection id="voice" title={t('voice')}>
      <VoiceLine key={lang} lang={lang} voices={voices} />
    </SettingsSection>
  );
}
