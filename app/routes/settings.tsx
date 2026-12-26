import { useEffect, useState } from 'react';
import type { MetaFunction } from 'react-router';

import { SettingsScreen } from '#app/components/settings/settings-screen';
import type { Voices } from '#app/components/settings/device-facts';
import { useSectionLink } from '#app/hooks/use-section-link';
import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';
import { getPacks, getSpeech } from '#app/lib/ai/device';
import type { Packs } from '#app/lib/packs/manifest';
import { deviceFiles } from '#app/lib/store/device-files';
import { closedWords } from '#app/lib/sync/client/closed-words';
import { leftOverWords } from '#app/lib/sync/client/left-over-words';

export const meta: MetaFunction = ({ matches }) => {
  const language = metaLanguage(matches);
  return [
    { title: documentTitle(language, 'settings.metaTitle') },
    { name: 'description', content: metaTitle(language, 'settings.metaDescription') },
  ];
};

/** A browser with no speech output has no voice of any language. */
const NO_VOICES: Voices = { localVoices: async () => [] };

export default function SettingsRoute() {
  useSectionLink();
  const [device, setDevice] = useState<{ packs: Packs; voices: Voices } | null>(null);
  // The pack client and the voices need the browser, so they are made after the first render, never on a server.
  useEffect(() => setDevice({ packs: getPacks(), voices: getSpeech() ?? NO_VOICES }), []);
  return <SettingsScreen packs={device?.packs ?? null} voices={device?.voices ?? null} files={deviceFiles} leftOver={leftOverWords} closed={closedWords} />;
}
