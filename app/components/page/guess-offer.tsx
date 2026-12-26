import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PackOffer } from '#app/components/page/pack-offer';
import { useEngineStatus } from '#app/components/page/use-engine-status';
import { usePackCost } from '#app/components/page/use-pack-cost';
import { getPair, type GetOutcome } from '#app/lib/page/get-pair';
import type { Direction } from '#app/lib/page/pair';
import { usePageServices } from '#app/lib/page/services';

const OUTCOME = {
  'tap-again': 'translate:betterAgain',
  failed: 'word:guessFailed',
  offline: 'word:guessOffline',
} as const satisfies Record<GetOutcome, string>;

/** While another note or another tab loads the same pack, this one looks again after this time. */
const LOOK_AGAIN_MS = 1000;

/**
 * Nothing here knows the word. The engine could guess it, but a word of the answer goes the other way than the
 * sentence did, and that direction is a pack of its own. So the note offers it, with its cost.
 */
export function GuessOffer({ direction, onArrived }: { direction: Direction; onArrived: () => void }) {
  const { t } = useTranslation(['word', 'translate']);
  const { translator } = usePageServices();
  const costOf = usePackCost(direction);
  const [progress, setProgress] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<GetOutcome | null>(null);
  const [round, setRound] = useState(0);
  const status = useEngineStatus(direction, String(round));
  const isElsewhere = progress === null && status?.state === 'downloading';
  const isHere = round > 0 && progress === null && status?.state === 'ready';

  useEffect(() => {
    if (!isElsewhere) return;
    const timer = setTimeout(() => setRound((count) => count + 1), LOOK_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [isElsewhere, round]);
  const arrived = useEffectEvent(onArrived);
  useEffect(() => {
    if (isHere) arrived();
  }, [isHere]);

  if (status === null) return null;
  if (status.state === 'ready' || status.state === 'unavailable') {
    return <p className="mt-2 text-sm text-muted-foreground">{t('word:nothingFound')}</p>;
  }
  const get = async (): Promise<void> => {
    setProgress(0);
    setOutcome(null);
    const end = await getPair({ translator, direction, isOnline: navigator.onLine, onProgress: setProgress });
    setProgress(null);
    if (end === 'here') onArrived();
    if (end !== 'here') setOutcome(end);
  };
  return (
    <PackOffer
      label={t('word:guessGet')}
      cost={costOf(status.bytes)}
      progress={progress ?? (isElsewhere ? (status.progress ?? 0) : null)}
      outcome={outcome === null ? null : t(OUTCOME[outcome])}
      onGet={() => void get()}
    />
  );
}
