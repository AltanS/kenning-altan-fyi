import { useEffect, useState } from 'react';

import type { EngineStatus } from '#app/lib/ai/contracts';
import { pairKey } from '#app/lib/lang';
import type { Direction } from '#app/lib/page/pair';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';

/**
 * Whether the engine for a direction is here. null until it is known, and never the status of another pair:
 * the button must not name a cost that belongs to the pair before. `round` asks again, after a run ended.
 */
export function useEngineStatus({ from, to }: Direction, round: string): EngineStatus | null {
  const { translator } = usePageServices();
  const key = pairKey(from, to);
  const [known, setKnown] = useState<{ key: string; status: EngineStatus } | null>(null);
  useEffect(() => {
    let isCurrent = true;
    const ask = async (): Promise<void> => {
      const status = await translator.status(from, to);
      if (isCurrent) setKnown({ key: pairKey(from, to), status });
    };
    ask().catch((cause: Error) => reportError(cause, { operation: 'engine-status' }));
    return () => {
      isCurrent = false;
    };
  }, [translator, from, to, round]);
  return known?.key === key ? known.status : null;
}
