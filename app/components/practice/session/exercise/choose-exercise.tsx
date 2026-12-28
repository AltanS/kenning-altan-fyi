import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { chooseOptions } from '#app/lib/tutor/exercise/choose-options';
import type { ChooseItem } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { pickGloss, type LearnerSetup } from '../../learner/learner-setup';
import { languageName } from '../../text/language-name';
import { isGapAll, splitGap } from '../word-view';
import { ActionRow } from './actions';
import { AnswerStage } from './answer-stage';
import { CueLine } from './cue-line';
import { SentencePrompt } from './prompt-block';
import { useNumberKeys } from './use-number-keys';

export interface ChooseExerciseProps {
  item: ChooseItem;
  lang: Lang;
  setup: LearnerSetup;
  seed: string;
  /** What was picked, '' after "Show me", null while the learner chooses. */
  picked: string | null;
  rightAnswer: string;
  onPick: (option: string) => void;
  onReveal: () => void;
}

const OPTION =
  'flex min-h-13 items-center gap-3 rounded-xl border-2 px-4 py-2 text-left font-mono text-lg shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/** What an option is once the answer is in. 'rest' was neither right nor picked. */
type OptionState = 'open' | 'right' | 'wrong' | 'rest';

/** No gold after the check: gold is the button to press next. The wrong pick has a dashed line beside its colour. */
const LOOKS = {
  open: 'cursor-pointer border-border-strong bg-card font-medium hover:border-target hover:text-target',
  right: 'border-success bg-success-subtle font-semibold text-success',
  wrong: 'border-dashed border-miss bg-miss-subtle text-miss',
  rest: 'border-border bg-card text-muted-foreground',
} as const satisfies Record<OptionState, string>;

function optionState(
  option: string,
  { picked, rightAnswer }: Pick<ChooseExerciseProps, 'picked' | 'rightAnswer'>,
): OptionState {
  if (picked === null) return 'open';
  if (option === rightAnswer) return 'right';
  return option === picked ? 'wrong' : 'rest';
}

/** The mark of an option, and the same in words for who does not see it. */
function OptionMark({ state }: { state: OptionState }) {
  const { t, i18n } = useTranslation('session');
  if (state === 'open' || state === 'rest') return null;
  const isRight = state === 'right';
  return (
    <>
      <span lang={i18n.language} className="sr-only">
        {t(isRight ? 'optionRight' : 'optionWrong')}
      </span>
      {isRight ?
        <Check aria-hidden="true" className="size-5 shrink-0 text-success" />
      : <X aria-hidden="true" className="size-5 shrink-0 text-miss" />}
    </>
  );
}

/** The blank of the sentence, and in its place the right answer once one was picked. */
function Blank({ answer }: { answer: string | null }) {
  if (answer !== null) {
    return (
      <b className="mx-0.5 rounded-lg border-2 border-success bg-success-subtle box-decoration-clone px-2.5 py-1 font-semibold text-success">
        {answer}
      </b>
    );
  }
  return (
    <>
      <span
        aria-hidden="true"
        className="mx-0.5 inline-block h-10 min-w-24 rounded-lg border-2 border-dashed border-target bg-card align-middle shadow-xs"
      />
      <span className="sr-only">...</span>
    </>
  );
}

/** One sentence with a blank and two to four words for it, or two to four whole sentences. A tap is the answer. */
export function ChooseExercise({
  item,
  lang,
  setup,
  seed,
  picked,
  rightAnswer,
  onPick,
  onReveal,
}: ChooseExerciseProps) {
  const { t, i18n } = useTranslation('session');
  const options = useMemo(() => chooseOptions({ item, lang, seed }), [item, lang, seed]);
  const firstRef = useRef<HTMLButtonElement>(null);
  const isAnswered = picked !== null;
  const { before, after } = splitGap(item.sentence);
  const isSentence = isGapAll(item.sentence);

  useEffect(() => {
    firstRef.current?.focus({ preventScroll: true });
  }, []);

  const pickAt = useCallback(
    (index: number) => {
      const option = options[index];
      if (option !== undefined) onPick(option);
    },
    [options, onPick],
  );
  useNumberKeys({ count: options.length, isActive: !isAnswered, onPick: pickAt });

  return (
    <div>
      <SentencePrompt gloss={pickGloss(item.gloss, setup)} />
      <AnswerStage lang={lang} cue={isAnswered ? undefined : <span className="max-md:hidden">{t('chooseCue')}</span>}>
        {!isSentence && (
          <p
            lang={lang}
            className="mt-3 font-mono text-xl leading-[3.25rem] font-medium wrap-anywhere sm:text-[1.375rem]"
          >
            {before}
            <Blank answer={isAnswered ? rightAnswer : null} />
            {after}
          </p>
        )}
        {item.cue !== undefined && !isSentence && <CueLine cue={item.cue} lang={lang} />}
        <fieldset
          aria-label={t(isSentence ? 'chooseSentence' : 'choose', { language: languageName(lang, i18n.language) })}
          className={cn('mt-4 grid gap-2.5', !isSentence && options.length % 2 === 0 && 'sm:grid-cols-2')}
        >
          {options.map((option, index) => {
            const state = optionState(option, { picked, rightAnswer });
            return (
              <button
                key={option}
                ref={index === 0 ? firstRef : undefined}
                type="button"
                lang={lang}
                disabled={isAnswered}
                onClick={() => onPick(option)}
                className={cn(OPTION, LOOKS[state])}
              >
                <kbd
                  aria-hidden="true"
                  className="grid size-6 shrink-0 place-items-center rounded-md border bg-surface-subtle font-sans text-xs font-semibold text-muted-foreground max-md:hidden"
                >
                  {index + 1}
                </kbd>
                <span className={cn('min-w-0 flex-1 wrap-anywhere', state === 'wrong' && 'line-through')}>
                  {option}
                </span>
                <OptionMark state={state} />
              </button>
            );
          })}
        </fieldset>
      </AnswerStage>
      {!isAnswered && (
        <ActionRow>
          <Button type="button" variant="ghost" onClick={onReveal} className="h-11">
            {t('show')}
          </Button>
        </ActionRow>
      )}
    </div>
  );
}
