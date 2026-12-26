/** Settings with what only the browser can make: the pack client and the voices. */
import { useEffect, useState } from 'react';

import { getPacks, getSpeech } from '#app/lib/ai/device';
import type { Packs } from '#app/lib/packs/manifest';
import { deviceFiles } from '#app/lib/store/device-files';
import { closedWords } from '#app/lib/sync/client/closed-words';
import { leftOverWords } from '#app/lib/sync/client/left-over-words';
import type { Voices } from './device-facts';
import { SettingsScreen } from './settings-screen';

/** A browser with no speech output has no voice of any language. */
const NO_VOICES: Voices = { localVoices: async () => [] };

export function SettingsPage({ isConnecting = false }: { isConnecting?: boolean }) {
  const [device, setDevice] = useState<{ packs: Packs; voices: Voices } | null>(null);
  // The pack client and the voices need the browser, so they are made after the first render, never on a server.
  useEffect(() => setDevice({ packs: getPacks(), voices: getSpeech() ?? NO_VOICES }), []);
  return (
    <SettingsScreen
      packs={device?.packs ?? null}
      voices={device?.voices ?? null}
      files={deviceFiles}
      leftOver={leftOverWords}
      closed={closedWords}
      isConnecting={isConnecting}
    />
  );
}
