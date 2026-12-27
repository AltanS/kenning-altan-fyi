import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { GuessOffer } from '#app/components/page/guess-offer';
import { PracticeFoot } from '#app/components/page/practice-foot';
import { WordBody } from '#app/components/page/word-body';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { learnerWord, type LearnerWord } from '#app/lib/page/learner-word';
import { markedMeaning } from '#app/lib/page/marked-meaning';
import { learnWord, takesLookups } from '#app/lib/page/record';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';

export interface OpenWordProps {
  id?: string;
  surface: string;
  lang: Lang;
  into: Lang;
  studied: Lang;
  entryId: string;
  /** True when the reader asks for this word now. An old entry that is opened again is reading and writes nothing. */
  isLookup: boolean;
}

interface FoundWord {
  answer: WordAnswer;
  lexicon: Lexicon | null;
  word: LearnerWord | null;
}

function useFoundWord({ surface, lang, into, studied, entryId, isLookup }: OpenWordProps, round: number) {
  const store = useStore();
  const { lookUp, lexicon } = usePageServices();
  const [found, setFound] = useState<FoundWord | null>(null);
  useEffect(() => {
    let isOpen = true;
    const read = async (): Promise<void> => {
      const [answer, list] = await Promise.all([lookUp({ surface, lang, into }), lexicon()]);
      const marked = await markedMeaning(store, { answer, studied });
      const word = learnerWord({ answer, studied, conceptId: marked, lexicon: list });
      if (!isOpen) return;
      setFound({ answer, lexicon: list, word });
      if (!isLookup || word === null || !(await takesLookups(store))) return;
      await learnWord(store, { word, source: 'looked-up', entryId, context: null, now: Date.now() });
    };
    read().catch((cause: Error) => reportError(cause, { operation: 'open-entry' }));
    return () => {
      isOpen = false;
    };
  }, [store, lookUp, lexicon, surface, lang, into, studied, entryId, isLookup, round]);
  return found;
}

/** One word opened in place, under the line it belongs to. */
export function OpenWord(props: OpenWordProps) {
  const { id, lang, into, studied, entryId, isLookup } = props;
  const { t } = useTranslation('word');
  const [round, setRound] = useState(0);
  const found = useFoundWord(props, round);
  return (
    <div id={id} className="mt-1 rounded-lg bg-muted px-4 py-3 dark:**:border-foreground/20" aria-busy={found === null}>
      {found === null && <p className="text-sm text-muted-foreground">{t('lookingUp')}</p>}
      {found !== null && <WordBody {...found} studied={studied} entryId={entryId} />}
      {found?.answer.layers.length === 0 && (
        <GuessOffer direction={{ from: lang, to: into }} onArrived={() => setRound(round + 1)} />
      )}
      {isLookup && found?.word && <PracticeFoot word={found.word} />}
    </div>
  );
}
