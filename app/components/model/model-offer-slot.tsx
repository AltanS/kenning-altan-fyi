import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { MODEL_PACKS } from '#app/lib/ai/lm/client';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { anyOpen } from './gate-rules';
import { ModelOfferView } from './model-offer-view';
import { modelBytes, shouldOffer } from './model-pack';
import { useModelServices } from './services';
import { gigabytes } from './size-text';

/** Asks the store only on a device that could run the model, so a phone never reads it for this. */
function Offer({ bytes }: { bytes: number }) {
  const { kv } = useStore();
  const { i18n } = useTranslation('explain');
  const [isShown, setShown] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    async function isDue(): Promise<boolean> {
      const [translated, offer] = await Promise.all([kv.get('sentencesTranslated'), kv.get('modelOffer')]);
      return shouldOffer({ hasOpenFeature: true, isOnDevice: false, translated, offer });
    }
    isDue()
      .then((due) => isCurrent && setShown(due))
      .catch((cause: Error) => reportError(cause, { operation: 'model-offer' }));
    return () => {
      isCurrent = false;
    };
  }, [kv]);

  if (!isShown) return null;
  const refuse = () => {
    setShown(false);
    kv.set('modelOffer', 'refused').catch((cause: Error) => reportError(cause, { operation: 'model-offer-refuse' }));
  };
  return <ModelOfferView size={gigabytes(bytes, i18n.language)} onRefuse={refuse} />;
}

/** The one line that offers the model on a laptop that can run it. */
export function ModelOfferSlot() {
  const { getLanguageModel, getPacks, featureGate } = useModelServices();
  const [bytes, setBytes] = useState<number | null>(null);

  useEffect(() => {
    let isCurrent = true;
    async function find(): Promise<number | null> {
      const model = await getLanguageModel();
      if (model === null || !anyOpen(featureGate, model.modelId)) return null;
      const packs = getPacks();
      if ((await packs.installed(MODEL_PACKS[model.runtime].model)) !== null) return null;
      const manifest = await packs.listed();
      return manifest === null ? null : modelBytes(manifest, model.runtime);
    }
    find()
      .then((found) => isCurrent && setBytes(found))
      .catch((cause: Error) => reportError(cause, { operation: 'model-offer' }));
    return () => {
      isCurrent = false;
    };
  }, [getLanguageModel, getPacks, featureGate]);

  return bytes === null ? null : <Offer bytes={bytes} />;
}
