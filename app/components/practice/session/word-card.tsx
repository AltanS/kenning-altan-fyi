/** A word on the page without a field: a new one, and one to remember. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Check, CheckCheck, Eye, RotateCcw, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { LangNotes } from '#app/components/lang-notes';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { languageName } from '../text/language-name';
import { GuessMark } from '../ui/guess-mark';
import { ActionRow, MAIN_ACTION } from './exercise/actions';
import { AnswerStage } from './exercise/answer-stage';
import { PromptBlock, useMeaningLabel } from './exercise/prompt-block';
import { useNumberKeys } from './exercise/use-number-keys';
import type { WordView } from './task';
import type { SessionActions } from './use-session';
import { wordWithArticle } from './written-line';

function WordStage({ word, lang }: { word: WordView; lang: Lang }) {
  const { t, i18n } = useTranslation('session');
  const { context } = word;
  return (
    <AnswerStage lang={lang} label={t('wordIn', { language: languageName(lang, i18n.language) })}>
      <p lang={lang} className="mt-3 font-mono text-3xl leading-tight font-bold tracking-tight wrap-anywhere">
        {wordWithArticle(word)}
      </p>
      {context !== null && (
        <p lang={lang} className="mt-2 font-mono text-lg leading-snug wrap-anywhere">
          {context.before}
          <b className="font-bold text-target underline decoration-dotted decoration-2 underline-offset-4">
            {context.form}
          </b>
          {context.after}
        </p>
      )}
    </AnswerStage>
  );
}

function Meaning({ word }: { word: WordView }) {
  const { t } = useTranslation('session');
  const { gloss, hint, notes, context, isMachineGuess } = word;
  const label = useMeaningLabel(gloss);
  return (
    <PromptBlock label={label}>
      {gloss === null ?
        <p className="mt-2 text-muted-foreground">{t('noMeaning')}</p>
      : <p lang={gloss.lang} className="mt-2 text-2xl leading-snug font-bold tracking-tight wrap-anywhere">
          {gloss.text}
        </p>
      }
      {hint !== null && <p className="text-sm text-muted-foreground">{hint}</p>}
      <LangNotes notes={notes} />
      {context?.gloss != null && (
        <p lang={context.gloss.lang} className="mt-1.5 text-muted-foreground">
          {context.gloss.text}
        </p>
      )}
      {isMachineGuess && (
        <p className="mt-2">
          <GuessMark />
        </p>
      )}
    </PromptBlock>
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
      <WordStage word={word} lang={lang} />
      <Meaning word={word} />
      <p className="mt-4 text-sm text-muted-foreground">{t('meetNote')}</p>
      <ActionRow>
        <Button ref={nextRef} type="button" onClick={onNext} className={MAIN_ACTION}>
          {t('next')}
          <ArrowRight aria-hidden="true" />
        </Button>
      </ActionRow>
      <div className="mt-2">{leaveOut}</div>
    </div>
  );
}

type Grade = Parameters<SessionActions['grade']>[0];

/** The sign says it beside the words, and the order is always the same. */
const GRADES = [
  { grade: 'again', icon: RotateCcw, ink: 'border-dashed border-miss-border text-miss' },
  { grade: 'good', icon: Check, ink: '' },
  { grade: 'easy', icon: CheckCheck, ink: 'border-success-border text-success' },
] as const satisfies readonly { grade: Grade; icon: LucideIcon; ink: string }[];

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
      const found = GRADES[index];
      if (found !== undefined) onGrade(found.grade);
    },
    [onGrade],
  );
  useNumberKeys({ count: GRADES.length, isActive: isTurned, onPick: gradeAt });

  return (
    <div>
      <WordStage word={word} lang={lang} />
      <div aria-live="polite">{isTurned && <Meaning word={word} />}</div>
      {!isTurned && (
        <>
          {/* The dashed box is a blank: what belongs there is in the head of the learner. */}
          <p className="mt-5 rounded-xl border-2 border-dashed border-border-strong bg-surface-subtle px-4 py-6 text-center text-muted-foreground">
            {t('flipNote')}
          </p>
          <ActionRow>
            <Button ref={turnRef} type="button" onClick={() => setIsTurned(true)} className={MAIN_ACTION}>
              <Eye aria-hidden="true" />
              {t('turn')}
            </Button>
          </ActionRow>
        </>
      )}
      {isTurned && (
        <fieldset ref={gradesRef} aria-label={t('judgeWord')} tabIndex={-1} className="outline-none">
          <p className="mt-5 font-semibold">{t('judgeWord')}</p>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
            {GRADES.map(({ grade, icon: Icon, ink }, index) => (
              <Button
                key={grade}
                type="button"
                variant={grade === 'good' ? 'default' : 'outline'}
                onClick={() => onGrade(grade)}
                className={cn('h-auto min-h-11 px-2 py-2 max-sm:flex-col max-sm:gap-1', ink)}
              >
                <Icon aria-hidden="true" />
                {t(`grade.${grade}`)}
                <kbd aria-hidden="true" className="hidden font-sans text-xs font-medium opacity-70 md:inline">
                  {index + 1}
                </kbd>
              </Button>
            ))}
          </div>
          <div className="mt-2">{leaveOut}</div>
        </fieldset>
      )}
    </div>
  );
}
