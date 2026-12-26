/**
 * What the page shows about this device. Read in effects, never while rendering.
 * Each part arrives on its own: `undefined` while it is read, `null` when the
 * browser would not say.
 */
import { useEffect, useState } from 'react';
import { z } from 'zod';

import { detectCapability } from '#app/lib/ai/capability';
import { getPacks, getSpeech } from '#app/lib/ai/device';
import { LANGS, type Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { readPairs } from './engines';
import type { BrowserName } from './report';

export type Read<Value> = Value | null | undefined;

export interface StorageFacts {
  usedBytes: number | null;
  freeBytes: number | null;
  packBytes: number;
  persisted: boolean | null;
}

export interface VoiceFacts {
  lang: Lang;
  names: string[];
}

async function readStorage(): Promise<StorageFacts> {
  const [estimate, persisted, packBytes] = await Promise.all([
    navigator.storage?.estimate?.() ?? null,
    navigator.storage?.persisted?.() ?? null,
    getPacks().usedBytes(),
  ]);
  const usedBytes = estimate?.usage ?? null;
  const quota = estimate?.quota ?? null;
  const freeBytes = quota === null || usedBytes === null ? null : Math.max(0, quota - usedBytes);
  return { usedBytes, freeBytes, packBytes, persisted };
}

async function readVoices(): Promise<VoiceFacts[]> {
  const speech = getSpeech();
  return Promise.all(
    LANGS.map(async (lang) => ({ lang, names: ((await speech?.localVoices(lang)) ?? []).map((voice) => voice.name) })),
  );
}

/** Not in the DOM types yet, and missing in Firefox and Safari. */
const brandsSchema = z.object({
  userAgentData: z
    .object({ platform: z.string(), brands: z.array(z.object({ brand: z.string(), version: z.string() })) })
    .optional(),
});

async function readBrowserName(): Promise<BrowserName> {
  const data = brandsSchema.parse(navigator).userAgentData;
  return { userAgent: navigator.userAgent, platform: data?.platform ?? navigator.platform, brands: data?.brands ?? [] };
}
/** `load` has to be a function that never changes. A new `version` reads again. */
function useRead<Value>(load: () => Promise<Value>, version: number): Read<Value> {
  const [value, setValue] = useState<Read<Value>>();
  useEffect(() => {
    let isCurrent = true;
    const read = async (): Promise<void> => {
      try {
        const next = await load();
        if (isCurrent) setValue(() => next);
      } catch (cause) {
        reportError(cause, { operation: 'device-check' });
        if (isCurrent) setValue(null);
      }
    };
    void read();
    return () => {
      isCurrent = false;
    };
  }, [load, version]);
  return value;
}

/** `version` rises after a test, because a test can download a pack. */
export function useDeviceFacts(version: number) {
  return {
    capability: useRead(detectCapability, version),
    storage: useRead(readStorage, version),
    voices: useRead(readVoices, version),
    pairs: useRead(readPairs, version),
    browser: useRead(readBrowserName, version),
  };
}

export type DeviceFacts = ReturnType<typeof useDeviceFacts>;
