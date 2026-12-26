import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { Lang } from '#app/lib/lang';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { useLive, useStore } from '#app/lib/store/use-live';
import { useLocalVoice, type Voices } from './device-facts';
import { personProfile } from './profile-model';
import { SettingsSection } from './row';

function VoiceLine({ lang, voices }: { lang: Lang; voices: Voices | null }) {
  const { t, i18n } = useTranslation('settings');
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const voice = useLocalVoice({ voices, lang });
  const language = localizedLanguageName({ code: lang, uiLanguage });
  if (voice === undefined) return <p className="mt-2 min-h-5 text-sm" />;
  return <p className="mt-2 text-sm">{voice === null ? t('voiceNone', { language }) : t('voiceBody', { language, voice })}</p>;
}

/** The voice of the learned language. Before one is chosen, the section says nothing. */
export function VoiceSection({ voices }: { voices: Voices | null }) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const rows = useLive(
    useCallback(() => store.rows.profile.list(), [store]),
    null,
  );
  const lang = rows === null ? null : personProfile(rows, DEFAULT_LANGUAGE).activeLang;
  if (lang === null) return null;
  return (
    <SettingsSection id="voice" title={t('voice')}>
      <VoiceLine key={lang} lang={lang} voices={voices} />
    </SettingsSection>
  );
}
