import { useEffect, useState } from 'react';

import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { usePageServices } from '#app/lib/page/services';

const LOOK_AGAIN_MS = 15_000;

/** The word list. undefined while it is read, null when it is not on this device. */
export function useLexicon(): Lexicon | null | undefined {
  const { lexicon } = usePageServices();
  const [found, setFound] = useState<Lexicon | null | undefined>(undefined);
  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (): Promise<void> => {
      const list = await lexicon();
      if (!isCurrent) return;
      setFound(list);
      // It can still be on its way, or the network comes back.
      if (list === null) timer = setTimeout(() => void read(), LOOK_AGAIN_MS);
    };
    void read();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [lexicon]);
  return found;
}
