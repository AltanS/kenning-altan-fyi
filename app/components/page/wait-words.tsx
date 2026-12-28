import { useTranslation } from 'react-i18next';

import { useLexicon } from '#app/components/page/use-lexicon';
import type { PageRequest } from '#app/lib/page/request';
import { waitWords } from '#app/lib/page/wait-words';

/** The words of the sentence that are here already. The wait should teach something. */
export function WaitWords({ request, className }: { request: PageRequest; className?: string }) {
  const { t } = useTranslation('translate');
  const lexicon = useLexicon();
  const words = lexicon === undefined || lexicon === null ? [] : waitWords(lexicon, request);
  if (words.length === 0) return null;
  return (
    <div className={className}>
      <p className="text-xs text-muted-foreground">{t('waitWords')}</p>
      <dl className="mt-1 grid grid-cols-[minmax(6rem,auto)_1fr] items-baseline gap-x-2.5 gap-y-1.5 py-1">
        {words.map(({ conceptId, word, answer }) => (
          <div key={conceptId} className="contents">
            <dt lang={request.from} className="text-sm text-muted-foreground">
              {word}
            </dt>
            <dd lang={request.to} className="font-mono font-medium text-target">
              {answer}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
