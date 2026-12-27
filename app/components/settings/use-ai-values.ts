/** What the learner has chosen for the AI section and this device keeps. None of it is a key. */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import type { Probe } from '#app/lib/ai/model/port';
import type { Lang } from '#app/lib/lang';
import { DEFAULT_LIMIT_USD } from '#app/lib/own-course/model-choice';
import { explainLangOf } from '#app/lib/page/app-lang';
import { reportError } from '#app/lib/report-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import { readerProfile } from './profile-model';
import { modelKey } from './ai-models';

export interface AiValues {
  limitUsd: number;
  stay: boolean;
  /** The learned language. Our tests of a talk are per language. */
  lang: Lang;
  classOf: (connectionId: string, model: string) => ModelClass | undefined;
  /** When a model of this connection was tested last. */
  testedAt: (connectionId: string) => number | null;
}

interface Kept {
  limitUsd: number;
  stay: boolean;
  probes: Record<string, Probe>;
  classes: Record<string, ModelClass>;
}

/** null while the store answers for the first time. */
export function useAiValues(): AiValues | null {
  const { kv, rows } = useStore();
  const { i18n } = useTranslation();
  const uiLanguage = explainLangOf(i18n.language);
  const kept = useLive(
    useCallback(async (): Promise<Kept> => {
      const [limitUsd, stay, probes, classes] = await Promise.all([kv.get('aiCourseLimitUsd'), kv.get('aiStay'), kv.get('aiProbes'), kv.get('aiClass')]);
      return { limitUsd: limitUsd ?? DEFAULT_LIMIT_USD, stay: stay ?? true, probes: probes ?? {}, classes: classes ?? {} };
    }, [kv]),
    null,
  );
  const lang = useLive(
    useCallback(async () => {
      const [profiles, items] = await Promise.all([rows.profile.list(), rows.items.list()]);
      return readerProfile({ profiles, items, uiLanguage }).lang;
    }, [rows, uiLanguage]),
    null,
  );
  if (kept === null) return null;
  const { limitUsd, stay, probes, classes } = kept;
  return {
    limitUsd,
    stay,
    // Before a language is chosen there is nothing to be tested in. English has the most results.
    lang: lang ?? 'en',
    classOf: (connectionId, model) => classes[modelKey(connectionId, model)],
    testedAt: (connectionId) => {
      const times = Object.entries(probes)
        .filter(([key]) => key.startsWith(connectionId + ' '))
        .map(([, { at }]) => at);
      return times.length === 0 ? null : Math.max(...times);
    },
  };
}

/** Runs a change of the learner. One that fails says so, and the screen keeps showing what is stored. */
export function useSave(): (work: () => Promise<void>) => Promise<void> {
  const { t } = useTranslation('settings');
  return async (work) => {
    try {
      await work();
    } catch (cause) {
      reportError(cause, { operation: 'change-ai' });
      toast.error(t('writeFailed'));
    }
  };
}
