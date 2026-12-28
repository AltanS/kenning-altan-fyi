import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { NudgeReason, OrderItem } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { pickGloss, type LearnerSetup } from '../../learner/learner-setup';
import type { AnswerTask } from '../check-answer';
import { AnswerActions } from './actions';
import { AnswerStage } from './answer-stage';
import { HintLine } from './hint-line';
import { hintText } from './hint-text';
import { NudgeText } from './nudge-text';
import type { Outcome } from './outcome';
import { SentencePrompt } from './prompt-block';

export interface OrderExerciseProps {
  task: AnswerTask;
  item: OrderItem;
  lang: Lang;
  setup: LearnerSetup;
  isHinted: boolean;
  nudge: NudgeReason | null;
  /** null while the learner places words. */
  outcome: Outcome | null;
  onCheck: (typed: string) => void;
  onHint: () => void;
  onReveal: () => void;
}

const TOKEN =
  'min-h-11 cursor-pointer rounded-lg border border-border-strong bg-card px-3.5 font-mono text-lg font-medium shadow-xs outline-none hover:border-target hover:text-target focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:hover:border-border-strong disabled:hover:text-foreground';

/** The line is one large blank: dashed while words are missing, and closed once it is full. */
const LINE = {
  open: 'border-dashed border-target bg-card',
  full: 'border-solid border-target bg-card',
  right: 'border-solid border-success bg-success-subtle',
  miss: 'border-dashed border-miss bg-miss-subtle',
  quiet: 'border-solid border-border-strong bg-card',
} as const satisfies Record<Outcome | 'open' | 'full', string>;

/** Tap the words into a line. A tap on a word in the line takes it back. The same word can occur twice, so places are counted. */
export function OrderExercise({
  task,
  item,
  lang,
  setup,
  isHinted,
  nudge,
  outcome,
  onCheck,
  onHint,
  onReveal,
}: OrderExerciseProps) {
  const { t } = useTranslation('session');
  const [line, setLine] = useState<readonly number[]>([]);
  const moved = useRef<number | null>(null);
  const tokens = useRef(new Map<number, HTMLButtonElement>());
  const noteId = useId();
  const bank = item.tokens.map((_, index) => index).filter((index) => !line.includes(index));
  const isFull = bank.length === 0;
  const isAnswered = outcome !== null;

  useEffect(() => {
    tokens.current.get(0)?.focus({ preventScroll: true });
  }, []);

  // The button is a new one after it moved. The focus follows the word, so the keyboard keeps its place.
  useEffect(() => {
    if (moved.current !== null) tokens.current.get(moved.current)?.focus({ preventScroll: true });
    moved.current = null;
  }, [line]);

  const toggle = (index: number): void => {
    moved.current = index;
    setLine((placed) => (placed.includes(index) ? placed.filter((other) => other !== index) : [...placed, index]));
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (isFull && !isAnswered) onCheck(line.map((index) => item.tokens[index] ?? '').join(' '));
  };

  const token = (index: number) => (
    <button
      key={index}
      ref={(node) => {
        if (node === null) tokens.current.delete(index);
        if (node !== null) tokens.current.set(index, node);
      }}
      type="button"
      lang={lang}
      disabled={isAnswered}
      onClick={() => toggle(index)}
      className={TOKEN}
    >
      {item.tokens[index]}
    </button>
  );

  return (
    <form noValidate onSubmit={submit}>
      <SentencePrompt gloss={pickGloss(item.gloss, setup)} />
      <AnswerStage lang={lang}>
        <fieldset
          aria-label={t('lineLabel')}
          className={cn(
            'mt-4 flex min-h-16 flex-wrap items-center gap-1.5 rounded-lg border-2 p-2 shadow-xs',
            LINE[outcome ?? (isFull ? 'full' : 'open')],
          )}
        >
          {line.length === 0 && !isAnswered && <span className="px-1.5 text-muted-foreground">{t('orderCue')}</span>}
          {line.map(token)}
        </fieldset>
        {!isAnswered && (
          <fieldset aria-label={t('bankLabel')} className="mt-4 flex min-h-11 flex-wrap gap-2">
            {bank.map(token)}
          </fieldset>
        )}
      </AnswerStage>
      <div id={noteId} aria-live="polite">
        {!isAnswered && isHinted && (
          <HintLine text={hintText(task, { lang, explainIn: setup.explainIn, t })} lang={lang} />
        )}
        {!isAnswered && nudge !== null && <NudgeText reason={nudge} lang={lang} explainIn={setup.explainIn} />}
      </div>
      {!isAnswered && <AnswerActions canCheck={isFull} isHinted={isHinted} onHint={onHint} onReveal={onReveal} />}
    </form>
  );
}
