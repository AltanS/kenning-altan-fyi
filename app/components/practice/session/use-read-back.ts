import { useEffect, useState } from 'react';

import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useContentSource } from '../content/content-context';

/** The learner's sentence as the translator of this device reads it. null when there is none, and until it answers. */
export function useReadBack({
  text,
  from,
  to,
}: {
  text: string | null;
  from: Lang;
  to: Lang;
}): { text: string; lang: Lang } | null {
  const { readBack } = useContentSource();
  const [answer, setAnswer] = useState<{ of: string; text: string } | null>(null);

  useEffect(() => {
    if (text === null) return;
    let isCurrent = true;
    const read = async (): Promise<void> => {
      try {
        const words = await readBack({ text, from, to });
        if (isCurrent && words !== null) setAnswer({ of: text, text: words });
      } catch (error) {
        reportError(error, { operation: 'read-back' });
      }
    };
    void read();
    return () => {
      isCurrent = false;
    };
  }, [readBack, text, from, to]);

  return answer === null || answer.of !== text ? null : { text: answer.text, lang: to };
}
