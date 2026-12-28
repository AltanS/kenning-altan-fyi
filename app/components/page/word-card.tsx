import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AskSlot } from '#app/components/model/ask-slot';
import { AnswerCard, MoreCard } from '#app/components/page/answer-card';
import { PracticeFoot } from '#app/components/page/practice-foot';
import { StandingNote } from '#app/components/page/standing-note';
import { useAttempt } from '#app/components/page/use-attempt';
import { WordBody } from '#app/components/page/word-body';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { learnerWord, type LearnerWord } from '#app/lib/page/learner-word';
import { pickMeaning } from '#app/lib/page/record';
import { learnerItemId } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';

export interface WordCardProps {
  answer: WordAnswer;
  /** The word list that gave the answer. */
  lexicon: Lexicon | null;
  word: LearnerWord | null;
  entryId: string;
  studied: Lang;
}

/** What a question is about: the word that the reader learns here, else the one that they looked up. */
function askedWord(answer: WordAnswer, word: LearnerWord | null) {
  if (word === null) {
    return { kind: 'word', lang: answer.lang, lemma: answer.surface, itemId: null, conceptId: null } as const;
  }
  const { lang, lemma, conceptId } = word;
  return { kind: 'word', lang, lemma, itemId: learnerItemId(word), conceptId } as const;
}

/** The answer to one word, and when it comes back. */
export function WordCard({ answer, lexicon, word: first, entryId, studied }: WordCardProps) {
  const { t } = useTranslation('translate');
  const store = useStore();
  const attempt = useAttempt();
  const [word, setWord] = useState(first);
  const lastWrite = useRef<Promise<void>>(Promise.resolve());

  const pick = (conceptId: string): void => {
    const next = learnerWord({ answer, studied, conceptId, lexicon });
    if (next === null) return;
    setWord(next);
    const earlier = lastWrite.current;
    attempt('pick-meaning', () => {
      // The arrow keys run through the meanings faster than the store writes. Each waits for the one before.
      const write = async (): Promise<void> => {
        await earlier.catch(() => undefined);
        await pickMeaning(store, { word: next, before: word, entryId, now: Date.now() });
      };
      lastWrite.current = write();
      return lastWrite.current;
    });
  };

  return (
    <>
      <AnswerCard label={t('answer')}>
        <div className="-mt-2">
          <WordBody answer={answer} lexicon={lexicon} studied={studied} word={word} entryId={entryId} onPick={pick} />
        </div>
        {word !== null && <PracticeFoot word={word} className="mt-4 border-target-border/60" />}
      </AnswerCard>
      <MoreCard>
        <StandingNote entryId={entryId} />
        <AskSlot anchor={askedWord(answer, word)} />
      </MoreCard>
    </>
  );
}
