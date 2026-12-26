import { useEffect, useState } from 'react';

import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { arrivingLexicon } from '#app/lib/page/read-patiently';
import { usePageServices } from '#app/lib/page/services';

const LOOK_AGAIN_MS = 15_000;

/** The word list. undefined while it is read or on its way, null when it is not on this device and does not come. */
export function useLexicon(): Lexicon | null | undefined {
  const services = usePageServices();
  const [found, setFound] = useState<Lexicon | null | undefined>(undefined);
  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async (): Promise<void> => {
      // A lookup stops waiting for a slow list. The screen does not: "not here" would name a cost that may not exist.
      const list = await arrivingLexicon(services);
      if (!isCurrent) return;
      setFound(list);
      // The network can come back.
      if (list === null) timer = setTimeout(() => void read(), LOOK_AGAIN_MS);
    };
    void read();
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [services]);
  return found;
}
