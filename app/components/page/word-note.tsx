import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AnswerLayers } from '#app/components/page/answer-layers';
import { IconButton, ListenButton } from '#app/components/page/icon-button';
import { PracticeFoot } from '#app/components/page/practice-foot';
import { StarButton } from '#app/components/page/star-button';
import { useEscape } from '#app/components/page/use-escape';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { headOf, learnerWord, layerOf, type LearnerWord } from '#app/lib/page/learner-word';
import { learnWord, takesLookups, type WordContext } from '#app/lib/page/record';
import { byItsSentence } from '#app/lib/page/sense-in-sentence';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

export interface WordNoteProps {
  id: string;
  /** The word as it stands in the sentence. */
  surface: string;
  isFirst: boolean;
  lang: Lang;
  into: Lang;
  sentence: string;
  sentenceGloss: string | null;
  entryId: string | null;
  /** False for the example of a first visit: nobody looked that sentence up. */
  goesIntoPractice: boolean;
  onClose: () => void;
  className?: string;
}

interface Found {
  answer: WordAnswer;
  word: LearnerWord | null;
}

/** Looks the word up when the note opens and in each new round, and writes the one row that brings it back. */
function useOpenedWord(props: WordNoteProps, round: number): Found | null {
  const { surface, isFirst, lang, into, sentence, sentenceGloss, entryId, goesIntoPractice } = props;
  const store = useStore();
  const { lookUp, lexicon } = usePageServices();
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    let isOpen = true;
    const open = async (): Promise<void> => {
      const [looked, list] = await Promise.all([lookUp({ surface, lang, into }), lexicon()]);
      const answer = byItsSentence(looked, { translation: sentenceGloss, lexicon: list });
      const word = learnerWord({ answer, studied: lang, conceptId: null, lexicon: list, isFirst });
      if (!isOpen) return;
      setFound({ answer, word });
      if (!goesIntoPractice || word === null || !(await takesLookups(store))) return;
      const context: WordContext = { sentence, gloss: sentenceGloss, form: surface };
      await learnWord(store, { word, source: 'opened', entryId, context, now: Date.now() });
    };
    open().catch((cause: Error) => reportError(cause, { operation: 'open-word' }));
    return () => {
      isOpen = false;
    };
  }, [store, lookUp, lexicon, surface, isFirst, lang, into, sentence, sentenceGloss, entryId, goesIntoPractice, round]);

  return found;
}

/** The card of a tapped word. It is not a sheet, so the sentence stays readable and the next word is one tap away. */
export function WordNote(props: WordNoteProps) {
  const { id, surface, lang, sentence, sentenceGloss, entryId, onClose, className } = props;
  const { t } = useTranslation('word');
  const [round, setRound] = useState(0);
  const found = useOpenedWord(props, round);
  const area = useRef<HTMLElement>(null);
  // The line cannot hear a key that is pressed in here when the note stands under the desk.
  useEscape(area, true, onClose);
  const list = found === null ? null : layerOf(found.answer, 'list');
  const head = list === null ? (found?.word?.lemma ?? surface) : headOf(list);
  return (
    <section
      ref={area}
      id={id}
      aria-label={head}
      aria-busy={found === null}
      className={cn(
        '@container rounded-2xl border border-border-strong bg-card p-5 text-base text-card-foreground shadow-sm motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in motion-safe:slide-in-from-top-1.5',
        className,
      )}
    >
      <div className="-mt-1.5 -mr-2 flex items-start gap-1">
        <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2.5 gap-y-1 pt-1.5">
          <b
            lang={lang}
            className="max-w-full rounded-lg border border-target-border bg-target-subtle px-2.5 py-0.5 font-mono text-xl font-semibold tracking-tight wrap-anywhere text-target"
          >
            {head}
          </b>
          {list !== null && <span className="text-sm text-muted-foreground">{t(`pos.${list.pos}`)}</span>}
        </p>
        {found?.word && (
          <StarButton word={found.word} entryId={entryId} context={{ sentence, gloss: sentenceGloss, form: surface }} />
        )}
        <ListenButton text={head} lang={lang} />
        <IconButton aria-label={t('closeNote', { word: head })} onClick={onClose}>
          <X className="size-4.5" aria-hidden="true" />
        </IconButton>
      </div>
      {found === null && <p className="mt-2 text-sm text-muted-foreground">{t('lookingUp')}</p>}
      {found !== null && <AnswerLayers answer={found.answer} onArrived={() => setRound(round + 1)} />}
      {found?.word && <PracticeFoot word={found.word} />}
    </section>
  );
}
