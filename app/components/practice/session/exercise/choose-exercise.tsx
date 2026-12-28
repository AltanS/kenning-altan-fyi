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
import { CueLine } from './cue-line';
import { Question } from './typed-exercise';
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
  'flex min-h-13 items-center gap-3 rounded-lg border bg-background px-4 py-2 text-left font-mono text-lg outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/** What an option is once the answer is in. 'rest' was neither right nor picked. */
type OptionState = 'open' | 'right' | 'wrong' | 'rest';

/** No gold after the check: gold is the button to press next. */
const LOOKS = {
  open: 'hover:border-brand-ink/40 hover:bg-primary/5',
  right: 'border-success bg-success/10 font-semibold ring-1 ring-success ring-inset',
  wrong: 'border-destructive bg-destructive/10',
  rest: 'text-muted-foreground',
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
      : <X aria-hidden="true" className="size-5 shrink-0 text-destructive" />}
    </>
  );
}

/** The blank of the sentence, and in its place the right answer once one was picked. */
function Blank({ answer }: { answer: string | null }) {
  if (answer !== null) return <b className="border-b-2 border-brand-ink/50 px-1 font-mono font-semibold">{answer}</b>;
  return (
    <>
      <span
        aria-hidden="true"
        className="inline-block h-7 min-w-18 border-b-2 border-brand-ink/50 align-baseline"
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
      <Question gloss={pickGloss(item.gloss, setup)} isLarge={false} />
      {!isSentence && (
        <p lang={lang} className="mt-2 text-[1.375rem] leading-[2.75rem]">
          {before}
          <Blank answer={isAnswered ? rightAnswer : null} />
          {after}
        </p>
      )}
      {item.cue !== undefined && !isSentence && <CueLine cue={item.cue} lang={lang} />}
      <fieldset
        aria-label={t(isSentence ? 'chooseSentence' : 'choose', { language: languageName(lang, i18n.language) })}
        className={cn('mt-4 grid gap-2', !isSentence && (options.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'))}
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
              <kbd aria-hidden="true" className="min-w-2.5 font-sans text-xs font-medium text-muted-foreground">
                {index + 1}
              </kbd>
              <span className="min-w-0 flex-1 wrap-anywhere">{option}</span>
              <OptionMark state={state} />
            </button>
          );
        })}
      </fieldset>
      {!isAnswered && (
        <ActionRow>
          <Button type="button" variant="ghost" onClick={onReveal} className="-ml-4 h-11">
            {t('show')}
          </Button>
        </ActionRow>
      )}
    </div>
  );
}
