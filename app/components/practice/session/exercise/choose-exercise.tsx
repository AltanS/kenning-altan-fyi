import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { chooseOptions } from '#app/lib/tutor/exercise/choose-options';
import type { ChooseItem } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { pickGloss, type LearnerSetup } from '../../learner/learner-setup';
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

function optionClasses({
  isAnswered,
  isKey,
  isPicked,
}: {
  isAnswered: boolean;
  isKey: boolean;
  isPicked: boolean;
}): string {
  if (!isAnswered) return cn(OPTION, 'hover:border-brand-ink/40 hover:bg-primary/5');
  if (isKey)
    return cn(
      OPTION,
      'border-brand-ink font-semibold ring-1 ring-brand-ink ring-inset',
      isPicked && 'bg-primary text-primary-foreground',
    );
  return cn(OPTION, isPicked ? 'border-transparent bg-primary text-primary-foreground' : 'opacity-45');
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
  const { t } = useTranslation('session');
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
          <span
            aria-hidden="true"
            className="inline-block h-7 min-w-18 border-b-2 border-brand-ink/50 align-baseline"
          />
          <span className="sr-only">...</span>
          {after}
        </p>
      )}
      {item.cue !== undefined && !isSentence && <CueLine cue={item.cue} lang={lang} />}
      <fieldset
        aria-label={t(isSentence ? 'chooseSentence' : 'choose')}
        className={cn('mt-4 grid gap-2', !isSentence && (options.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'))}
      >
        {options.map((option, index) => (
          <button
            key={option}
            ref={index === 0 ? firstRef : undefined}
            type="button"
            lang={lang}
            disabled={isAnswered}
            onClick={() => onPick(option)}
            className={optionClasses({ isAnswered, isKey: option === rightAnswer, isPicked: option === picked })}
          >
            <kbd
              aria-hidden="true"
              className="min-w-2.5 font-sans text-xs font-medium text-muted-foreground in-[.bg-primary]:text-inherit"
            >
              {index + 1}
            </kbd>
            <span className="min-w-0 flex-1 wrap-anywhere">{option}</span>
            {isAnswered && option === rightAnswer && <Check aria-hidden="true" className="size-4 shrink-0" />}
          </button>
        ))}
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
