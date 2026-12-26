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

/** The first local voice of a language: a name, null when there is none, undefined while looking. */
export function useLocalVoice({ voices, lang }: { voices: Voices | null; lang: Lang }): string | null | undefined {
  const [found, setFound] = useState<string | null>();
  useEffect(() => {
    if (voices === null) return;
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
