import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import type { NudgeReason, OrderItem } from '#app/lib/tutor/types';
import { pickGloss, type LearnerSetup } from '../../learner/learner-setup';
import type { AnswerTask } from '../check-answer';
import { AnswerActions } from './actions';
import { HintLine } from './hint-line';
import { hintText } from './hint-text';
import { NudgeText } from './nudge-text';
import { Question } from './typed-exercise';

export interface OrderExerciseProps {
  task: AnswerTask;
  item: OrderItem;
  lang: Lang;
  setup: LearnerSetup;
  isHinted: boolean;
  nudge: NudgeReason | null;
  isAnswered: boolean;
  onCheck: (typed: string) => void;
  onHint: () => void;
  onReveal: () => void;
}

const TOKEN =
  'min-h-11 rounded-md border bg-background px-3.5 font-mono text-lg outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:hover:bg-background';

/** Tap the words into a line. A tap on a word in the line takes it back. The same word can occur twice, so places are counted. */
export function OrderExercise({
  task,
  item,
  lang,
  setup,
  isHinted,
  nudge,
  isAnswered,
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
      <Question gloss={pickGloss(item.gloss, setup)} isLarge={false} />
      <fieldset
        aria-label={t('lineLabel')}
        className="mt-4 flex min-h-14 flex-wrap items-end gap-1.5 border-b-2 border-brand-ink pb-1.5"
      >
        {line.length === 0 && !isAnswered && (
          <span className="self-center px-1 text-muted-foreground">{t('orderCue')}</span>
        )}
        {line.map(token)}
      </fieldset>
      {!isAnswered && (
        <fieldset aria-label={t('bankLabel')} className="mt-4 flex min-h-11 flex-wrap gap-2">
          {bank.map(token)}
        </fieldset>
      )}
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
