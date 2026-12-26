import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { LanguageModel } from '#app/lib/ai/contracts';
import { MODEL_PACKS } from '#app/lib/ai/lm/client';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackState } from '#app/lib/packs/manifest';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { anyOpen } from './gate-rules';
import { modelBytes, modelRow } from './model-pack';
import { ModelSettingsView } from './model-settings-view';
import { useModelServices, type ModelServices } from './services';

const POLL_MS = 1000;

/** Kept outside the screen, so that Pause still works after the reader left Settings and came back. */
const downloads = new WeakMap<DevicePacks, AbortController>();

interface Found {
  model: LanguageModel;
  bytes: number;
  freeBytes: number | null;
}

/** null: no section at all, on a device with no model tier or with no open gate. */
async function findModel(services: ModelServices): Promise<Found | null> {
  const model = await services.getLanguageModel();
  if (model === null || !anyOpen(services.featureGate, model.modelId)) return null;
  const packs = services.getPacks();
  const manifest = await packs.listed();
  const bytes = manifest === null ? null : modelBytes(manifest, model.runtime);
  if (bytes === null) return null;
  const { freeBytes } = await services.detectCapability();
  return { model, bytes, freeBytes };
}

function ModelRows({ found }: { found: Found }) {
  const { getPacks } = useModelServices();
  const { kv } = useStore();
  const { t } = useTranslation('explain');
  const [state, setState] = useState<PackState | null>(null);
  const names = MODEL_PACKS[found.model.runtime];

  const refresh = useCallback(async () => {
    try {
      setState(await getPacks().state(names.model));
    } catch (cause) {
      reportError(cause, { operation: 'read-model-pack' });
    }
  }, [getPacks, names.model]);

  useEffect(() => void refresh(), [refresh]);

  const isMoving = state?.state === 'downloading' || state?.state === 'other-tab';
  useEffect(() => {
    if (!isMoving) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [isMoving, refresh]);

  if (state === null) return null;

  async function download(): Promise<void> {
    const packs = getPacks();
    const controller = new AbortController();
    downloads.set(packs, controller);
    setState({ state: 'downloading', received: 0, total: found.bytes });
    kv.set('modelOffer', 'accepted').catch((cause: Error) => reportError(cause, { operation: 'model-offer-accept' }));
    try {
      await packs.download(names.model, {
        signal: controller.signal,
        onProgress: (received, total) => setState({ state: 'downloading', received, total }),
      });
    } catch (cause) {
      // A pause is the reader's own doing. Any other failure shows in the state of the pack.
      if (!controller.signal.aborted) reportError(cause, { operation: 'download-model' });
    }
    await refresh();
  }

  async function remove(): Promise<void> {
    try {
      await found.model.unload();
      // The model goes first: an engine that is still required cannot be removed.
      await getPacks().remove(names.model);
      await getPacks().remove(names.engine);
    } catch (cause) {
      reportError(cause, { operation: 'remove-model' });
      toast.error(t('settings:writeFailed'));
    }
    await refresh();
  }

  return (
    <ModelSettingsView
      runtime={found.model.runtime}
      bytes={found.bytes}
      freeBytes={found.freeBytes}
      row={modelRow(state)}
      onDownload={() => void download()}
      onPause={() => downloads.get(getPacks())?.abort()}
      onRemove={() => void remove()}
    />
  );
}

/** The rows of Settings about the language model: size, download, pause, remove. */
export function ModelSettingsSlot() {
  const services = useModelServices();
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    let isCurrent = true;
    findModel(services)
      .then((answer) => isCurrent && setFound(answer))
      .catch((cause: Error) => reportError(cause, { operation: 'find-model' }));
    return () => {
      isCurrent = false;
    };
  }, [services]);

  return found === null ? null : <ModelRows found={found} />;
}
