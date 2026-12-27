/** The model files of this device, read again whenever one of them changes. */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import type { Arriving } from '#app/components/model/model-download';
import { DEVICE_MODELS, offersFor, type DeviceOffer } from '#app/lib/ai/lm/device-models';
import { reportError } from '#app/lib/report-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { AiBrowser } from './ai-browser';
import { deviceRows, type DeviceFiles, type DeviceRow } from './ai-device-model';
import type { AiServices } from './ai-services';

export interface AiDevice {
  isPhone: boolean;
  browser: AiBrowser;
  offers: readonly DeviceOffer[];
  rows: DeviceRow[];
  refresh: () => Promise<void>;
}

interface Facts extends DeviceFiles, Pick<AiDevice, 'isPhone' | 'browser' | 'offers'> {}

async function readFacts(ai: AiServices): Promise<Facts> {
  const packs = ai.getPacks();
  const [capability, browser, manifest] = await Promise.all([ai.detectCapability(), ai.readBrowser(), packs.listed()]);
  const states = await Promise.all(DEVICE_MODELS.map(async ({ packId }) => [packId, await packs.state(packId)] as const));
  return {
    isPhone: capability.mobile,
    browser,
    offers: offersFor(capability),
    states: new Map(states),
    listed: new Set(manifest?.packs.map(({ id }) => id)),
  };
}

const POLL_MS = 1000;
const NOTHING_FAILED: readonly string[] = [];
const nothing = (): null => null;

export function useArriving({ download }: Pick<AiServices, 'download'>): Arriving | null {
  return useSyncExternalStore(download.subscribe, download.read, nothing);
}

/** null until the device has answered. */
export function useAiDevice(ai: AiServices): AiDevice | null {
  const { kv } = useStore();
  const arriving = useArriving(ai);
  const failed = useLive(
    useCallback(async () => (await kv.get('aiDeviceModel'))?.failed ?? NOTHING_FAILED, [kv]),
    NOTHING_FAILED,
  );
  const [facts, setFacts] = useState<Facts | null>(null);

  const refresh = useCallback(async () => {
    try {
      setFacts(await readFacts(ai));
    } catch (cause) {
      reportError(cause, { operation: 'read-device-models' });
    }
  }, [ai]);

  // Also when a download ends: then the state of its pack is another one.
  const moving = arriving === null ? null : arriving.packId + String(arriving.isPaused);
  useEffect(() => void refresh(), [refresh, moving]);

  const rows = facts === null ? null : deviceRows({ ...facts, failed, arriving });
  const isElsewhere = rows?.some(({ kind }) => kind === 'elsewhere') === true;
  useEffect(() => {
    if (!isElsewhere) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [isElsewhere, refresh]);

  if (facts === null || rows === null) return null;
  const { isPhone, browser, offers } = facts;
  return { isPhone, browser, offers, rows, refresh };
}
