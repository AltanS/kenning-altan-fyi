/** Whether the one line that offers a model may show. After "Not now" it never shows by itself again. */
import { useCallback, useEffect, useState } from 'react';

import { reportError } from '#app/lib/report-error';
import type { KvValues } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { useTutorServices } from './tutor-services';

/** Sentences a learner translates before the line shows unasked. */
export const OFFER_AFTER = 5;

export interface OfferFacts {
  hasModel: boolean;
  translated: number | undefined;
  offer: KvValues['tutorOffer'] | undefined;
}

export function isOfferDue({ hasModel, translated, offer }: OfferFacts): boolean {
  if (hasModel || offer === 'refused' || offer === 'accepted') return false;
  return (translated ?? 0) >= OFFER_AFTER;
}

export interface OfferAnswer {
  isRefused: boolean;
  /** "Not now" */
  refuse: () => void;
}

/** For a line that the learner sees after a tap. */
export function useOfferAnswer(): OfferAnswer {
  const { kv } = useStore();
  const offer = useLive(
    useCallback(() => kv.get('tutorOffer'), [kv]),
    undefined,
  );
  const refuse = (): void => {
    kv.set('tutorOffer', 'refused').catch((cause: Error) => reportError(cause, { operation: 'tutor-offer-refuse' }));
  };
  return { isRefused: offer === 'refused', refuse };
}

/** For the line that shows unasked. */
export function useIsOfferDue(): boolean {
  const { kv, live } = useStore();
  const { tutor } = useTutorServices();
  const [isDue, setDue] = useState(false);
  useEffect(() => {
    let isCurrent = true;
    const read = () => Promise.all([kv.get('sentencesTranslated'), kv.get('tutorOffer'), kv.get('aiRoles')]);
    const report = (cause: unknown): void => reportError(cause, { operation: 'tutor-offer' });
    const stop = live.watch(
      read,
      ([translated, offer]) => {
        tutor
          .model()
          .then((model) => isCurrent && setDue(isOfferDue({ hasModel: model !== null, translated, offer })))
          .catch(report);
      },
      report,
    );
    return () => {
      isCurrent = false;
      stop();
    };
  }, [kv, live, tutor]);
  return isDue;
}
