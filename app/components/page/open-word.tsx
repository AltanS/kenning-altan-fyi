import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AnswerLayers } from '#app/components/page/answer-layers';
import { ListenButton } from '#app/components/page/icon-button';
import { PracticeFoot } from '#app/components/page/practice-foot';
import { StarButton } from '#app/components/page/star-button';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { headOf, layerOf, learnerWord, type LearnerWord } from '#app/lib/page/learner-word';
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
      const word = learnerWord({ answer, studied, conceptId: null, lexicon: list });
      if (!isOpen) return;
      setFound({ answer, word });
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
  const { id, surface, lang, entryId, isLookup } = props;
  const { t } = useTranslation('word');
  const [round, setRound] = useState(0);
  const found = useFoundWord(props, round);
  const head = found === null ? null : layerOf(found.answer, 'list');
  return (
    <div id={id} className="mt-1 rounded-lg bg-muted p-4 dark:**:border-foreground/20" aria-busy={found === null}>
      <div className="-mt-1.5 -mr-2 flex items-start gap-1">
        <p className="min-w-0 flex-1 pt-1.5">
          <b lang={lang} className="mr-2 font-mono text-xl font-semibold tracking-tight wrap-anywhere">
            {head === null ? surface : headOf(head)}
          </b>
          {head !== null && <span className="text-sm text-muted-foreground">{t(`pos.${head.pos}`)}</span>}
        </p>
        {found?.word && <StarButton word={found.word} entryId={entryId} context={null} />}
        <ListenButton text={surface} lang={lang} />
      </div>
      {found === null && <p className="mt-2 text-sm text-muted-foreground">{t('lookingUp')}</p>}
      {found !== null && <AnswerLayers answer={found.answer} onArrived={() => setRound(round + 1)} />}
      {isLookup && found?.word && <PracticeFoot word={found.word} />}
    </div>
  );
}
