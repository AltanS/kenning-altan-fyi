/** A word on the page without a field: a new one, and one to remember. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { LangNotes } from '#app/components/lang-notes';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { GuessMark } from '../ui/guess-mark';
import { ActionRow, MAIN_ACTION } from './exercise/actions';
import { useNumberKeys } from './exercise/use-number-keys';
import type { WordView } from './task';
import type { SessionActions } from './use-session';
import { wordWithArticle } from './written-line';

function WordHead({ word, lang }: { word: WordView; lang: Lang }) {
  const { context } = word;
  return (
    <>
      <p lang={lang} className="mt-3 font-mono text-2xl leading-snug font-semibold tracking-tight">
        {wordWithArticle(word)}
      </p>
      {context !== null && (
        <p lang={lang} className="mt-2 text-lg leading-snug">
          {context.before}
          <b className="font-mono font-semibold">{context.form}</b>
          {context.after}
        </p>
      )}
    </>
  );
}

function Meaning({ word }: { word: WordView }) {
  const { t } = useTranslation('session');
  const { gloss, hint, notes, context, isMachineGuess } = word;
  return (
    <div className="mt-4 border-t pt-4">
      {gloss === null ?
        <p className="text-muted-foreground">{t('noMeaning')}</p>
      : <p lang={gloss.lang} className="text-xl leading-snug font-medium">
          {gloss.text}
        </p>
      }
      {hint !== null && <p className="text-sm text-muted-foreground">{hint}</p>}
      <LangNotes notes={notes} />
      {context?.gloss != null && (
        <p lang={context.gloss.lang} className="mt-2 text-muted-foreground">
          {context.gloss.text}
        </p>
      )}
      {isMachineGuess && (
        <p className="mt-2">
          <GuessMark />
        </p>
      )}
    </div>
  );
}

/** A new word: the word, its meaning and its sentence. Nothing is asked yet. */
export function MeetWord({
  word,
  lang,
  onNext,
  leaveOut,
}: {
  word: WordView;
  lang: Lang;
  onNext: () => void;
  leaveOut: ReactNode;
}) {
  const { t } = useTranslation('session');
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    nextRef.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div>
      <WordHead word={word} lang={lang} />
      <Meaning word={word} />
      <p className="mt-4 text-sm text-muted-foreground">{t('meetNote')}</p>
      <ActionRow>
        <Button ref={nextRef} type="button" onClick={onNext} className={MAIN_ACTION}>
          {t('next')}
        </Button>
      </ActionRow>
      {leaveOut}
    </div>
  );
}

const GRADES = ['again', 'good', 'easy'] as const;

/** See the word, think of the meaning, turn the card, judge yourself. */
export function FlipWord({
  word,
  lang,
  onGrade,
  leaveOut,
}: {
  word: WordView;
  lang: Lang;
  onGrade: SessionActions['grade'];
  leaveOut: ReactNode;
}) {
  const { t } = useTranslation('session');
  const [isTurned, setIsTurned] = useState(false);
  const turnRef = useRef<HTMLButtonElement>(null);
  const gradesRef = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    turnRef.current?.focus({ preventScroll: true });
  }, []);

  // On the group and not on a button: a second press of Enter must not judge by itself.
  useEffect(() => {
    if (isTurned) gradesRef.current?.focus({ preventScroll: true });
  }, [isTurned]);

  const gradeAt = useCallback(
    (index: number) => {
      const grade = GRADES[index];
      if (grade !== undefined) onGrade(grade);
    },
    [onGrade],
  );
  useNumberKeys({ count: GRADES.length, isActive: isTurned, onPick: gradeAt });

  return (
    <div>
      <WordHead word={word} lang={lang} />
      <div aria-live="polite">{isTurned && <Meaning word={word} />}</div>
      {!isTurned && (
        <>
          <p className="mt-4 text-sm text-muted-foreground">{t('flipNote')}</p>
          <ActionRow>
            <Button ref={turnRef} type="button" onClick={() => setIsTurned(true)} className={MAIN_ACTION}>
              {t('turn')}
            </Button>
          </ActionRow>
        </>
      )}
      {isTurned && (
        <fieldset ref={gradesRef} aria-label={t('judgeWord')} tabIndex={-1} className="outline-none">
          <p className="mt-5 text-sm font-semibold">{t('judgeWord')}</p>
          <div className="mt-2 grid grid-cols-3 gap-2 pb-2">
            {GRADES.map((grade, index) => (
              <Button
                key={grade}
                type="button"
                variant={grade === 'good' ? 'default' : 'outline'}
                onClick={() => onGrade(grade)}
                className="h-11 px-2"
              >
                <kbd aria-hidden="true" className="hidden font-sans text-xs font-medium opacity-70 md:inline">
                  {index + 1}
                </kbd>
                {t(`grade.${grade}`)}
              </Button>
            ))}
          </div>
          {leaveOut}
        </fieldset>
      )}
    </div>
  );
}
