/** The models and the limit that this device uses, and "Stay connected" before there is an account. */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { DEFAULT_LIMIT_USD, DEFAULT_MODELS, type Models } from '#app/lib/own-course/model-choice';
import { reportError } from '#app/lib/report-error';
import type { KvValues } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

export interface ModelChoice {
  models: Models;
  limitUsd: number;
  stay: boolean;
}

type ChoiceKey = 'makerModels' | 'makerLimitUsd' | 'makerStay';

/** null while the store answers for the first time. */
export function useChoice(): ModelChoice | null {
  const { kv } = useStore();
  return useLive(
    useCallback(async (): Promise<ModelChoice> => {
      const [models, limitUsd, stay] = await Promise.all([kv.get('makerModels'), kv.get('makerLimitUsd'), kv.get('makerStay')]);
      return { models: models ?? DEFAULT_MODELS, limitUsd: limitUsd ?? DEFAULT_LIMIT_USD, stay: stay ?? false };
    }, [kv]),
    null,
  );
}

export function useKeepChoice(): <K extends ChoiceKey>(key: K, value: KvValues[K]) => void {
  const { kv } = useStore();
  const { t } = useTranslation('settings');
  return (key, value) => {
    kv.set(key, value).catch((cause: Error) => {
      reportError(cause, { operation: 'keep-model-choice' });
      toast.error(t('writeFailed'));
    });
  };
}
