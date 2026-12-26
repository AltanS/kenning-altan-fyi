/** What the browser says about its storage and its voices. Read in effects, never while rendering. */
import { useEffect, useState } from 'react';

import type { Speech } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';

export interface StorageFacts {
  /** null when the browser does not say. */
  persisted: boolean | null;
  usedBytes: number | null;
}

export type ReadStorage = () => Promise<StorageFacts>;

export const readBrowserStorage: ReadStorage = async () => {
  const storage = globalThis.navigator?.storage;
  const [persisted, estimate] = await Promise.all([storage?.persisted?.() ?? null, storage?.estimate?.() ?? null]);
  return { persisted, usedBytes: estimate?.usage ?? null };
};

export function useStorageFacts(read: ReadStorage): StorageFacts | null {
  const [facts, setFacts] = useState<StorageFacts | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const load = async (): Promise<void> => {
      const next = await read().catch(() => ({ persisted: null, usedBytes: null }));
      if (isCurrent) setFacts(next);
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [read]);
  return facts;
}

export type Voices = Pick<Speech, 'localVoices'>;

/** How long a browser gets to load its voice list before "no voice" is the answer. */
const VOICES_WAIT_MS = 1000;

/** Only voices that work on the device. The list arrives late in some browsers. */
export const browserVoices: Voices = {
  localVoices: async (lang) => {
    const synth = globalThis.speechSynthesis;
    if (synth === undefined) return [];
    if (synth.getVoices().length === 0) {
      await new Promise<void>((resolve) => {
        synth.addEventListener('voiceschanged', () => resolve(), { once: true });
        setTimeout(resolve, VOICES_WAIT_MS);
      });
    }
    return synth
      .getVoices()
      .filter((voice) => voice.localService && voice.lang.toLowerCase().startsWith(lang))
      .map((voice) => ({ id: voice.voiceURI, name: voice.name }));
  },
};

/** The first local voice of a language: a name, null when there is none, undefined while looking. */
export function useLocalVoice({ voices, lang }: { voices: Voices; lang: Lang }): string | null | undefined {
  const [found, setFound] = useState<string | null>();
  useEffect(() => {
    let isCurrent = true;
    const load = async (): Promise<void> => {
      const list = await voices.localVoices(lang).catch(() => []);
      if (isCurrent) setFound(list[0]?.name ?? null);
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [voices, lang]);
  return found;
}
