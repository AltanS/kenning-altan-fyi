/** The exercises one writes: the word, the gap, the form, the sentence. */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import type { FormItem, GapItem, NudgeReason } from '#app/lib/tutor/types';
import { pickGloss, type LearnerSetup, type ShownGloss } from '../../learner/learner-setup';
import { ExplainText } from '../../text/explain-text';
import { SlotTitle } from '../../text/slot-title';
import { Target } from '../../text/target-text';
import { GuessMark } from '../../ui/guess-mark';
import type { AnswerTask } from '../check-answer';
import type { WordView } from '../task';
import { splitGap } from '../word-view';
import { AnswerActions } from './actions';
import { hintText } from './hint-text';
import { InkField, type InkKind } from './ink-field';
import { LetterKeys, type Field } from './letter-keys';
import { NudgeText } from './nudge-text';

export interface TypedExerciseProps {
  task: AnswerTask;
  lang: Lang;
  setup: LearnerSetup;
  isHinted: boolean;
  nudge: NudgeReason | null;
  /** The answer is in: the field is locked and the buttons make room for the verdict. */
  isAnswered: boolean;
  /** The whole word or sentence that stays on the line once the answer is in. null leaves the field as it is. */
  settled: string | null;
  onCheck: (typed: string) => void;
  onHint: () => void;
  onReveal: () => void;
}

export function Question({ gloss, isLarge }: { gloss: ShownGloss | null; isLarge: boolean }) {
  if (gloss === null) return null;
  return (
    <p
      lang={gloss.lang}
      className={isLarge ? 'mt-3 text-2xl leading-snug font-medium tracking-tight' : 'mt-3 text-lg leading-snug'}
    >
      {gloss.text}
    </p>
  );
}

function WordQuestion({ word }: { word: WordView }) {
  return (
    <>
      <Question gloss={word.gloss} isLarge />
      {word.hint !== null && <p className="text-sm text-muted-foreground">{word.hint}</p>}
      {word.isMachineGuess && (
        <p className="mt-1">
          <GuessMark />
        </p>
      )}
    </>
  );
}

/** The sentence of a word, with a blank where the word stands. Only when it stands there in its basic form. */
function WordInSentence({ word, lang }: { word: WordView; lang: Lang }) {
  const { context, lemma } = word;
  if (context === null || context.form !== lemma) return null;
  return (
    <p lang={lang} className="mt-2 text-xl leading-[2.75rem]">
      {context.before}
      <span aria-hidden="true" className="inline-block h-6 min-w-18 border-b-2 border-brand-ink/50 align-baseline" />
      {context.after}
    </p>
  );
}

function GapSentence({ item, lang, field }: { item: GapItem; lang: Lang; field: ReactNode }) {
  const { t } = useTranslation('session');
  const { before, after } = splitGap(item.sentence);
  const mode = resolveAnswerMode(item, lang);
  const isStemPrinted = mode.mode === 'ending';
  return (
    <>
      <p lang={lang} className="mt-2 text-[1.375rem] leading-[2.75rem]">
        {before}
        <span className="whitespace-nowrap">
          {isStemPrinted && <span className="font-mono font-medium">{mode.stem}</span>}
          {field}
        </span>
        {after}
      </p>
      {!isStemPrinted && item.cue !== undefined && (
        <p className="text-sm text-muted-foreground">
          {item.open === true ? t('cueLetter') : t('cueWord')}{' '}
          <Target lang={lang} className="text-foreground">
            {item.cue}
          </Target>
        </p>
      )}
    </>
  );
}

function FormQuestion({
  item,
  lang,
  setup,
  field,
}: {
  item: FormItem;
  lang: Lang;
  setup: LearnerSetup;
  field: ReactNode;
}) {
  const gloss = pickGloss(item.gloss, setup);
  const mode = resolveAnswerMode(item, lang);
  return (
    <>
      <p className="mt-3 text-2xl leading-snug font-medium tracking-tight">
        <SlotTitle slot={item.slot} lang={lang} />
      </p>
      <p className="mt-1.5">
        <Target lang={lang} className="text-lg">
          {item.lemma}
        </Target>{' '}
        {gloss !== null && (
          <span lang={gloss.lang} className="text-muted-foreground">
            {gloss.text}
          </span>
        )}
      </p>
      {mode.mode === 'whole' ?
        field
      : <p lang={lang} className="mt-3 text-[1.375rem] leading-[2.75rem] whitespace-nowrap">
          <span className="font-mono font-medium">{mode.stem}</span>
          {field}
        </p>
      }
    </>
  );
}

/** The part of the answer that belongs into the field: the ending, when the stem is printed before it. */
function withoutStem(task: AnswerTask, answer: string, lang: Lang): string {
  if (task.kind !== 'exercise' || (task.item.type !== 'gap' && task.item.type !== 'form')) return answer;
  const mode = resolveAnswerMode(task.item, lang);
  // A learner may type the whole word after the printed stem. Then the stem would stand there twice.
  const isAfterStem = mode.mode === 'ending' && lowerCaseFor(answer, lang).startsWith(lowerCaseFor(mode.stem, lang));
  return isAfterStem ? answer.slice(mode.stem.length) : answer;
}

function fieldKindOf(task: AnswerTask, lang: Lang): InkKind {
  if (task.kind === 'recall') return 'line';
  const { item } = task;
  if (item.type === 'form') return resolveAnswerMode(item, lang).mode === 'ending' ? 'gap' : 'line';
  if (item.type === 'gap') return 'gap';
  return item.type === 'translate' ? 'text' : 'line';
}

function QuestionOf({
  task,
  lang,
  setup,
  field,
}: {
  task: AnswerTask;
  lang: Lang;
  setup: LearnerSetup;
  field: ReactNode;
}) {
  if (task.kind === 'recall') {
    return (
      <>
        <WordQuestion word={task.word} />
        <WordInSentence word={task.word} lang={lang} />
        {field}
      </>
    );
  }
  const { item, word } = task;
  const sentence = pickGloss(item.gloss, setup);
  if (item.type === 'gap') {
    return (
      <>
        {word === null ?
          <Question gloss={sentence} isLarge={false} />
        : <WordQuestion word={word} />}
        <GapSentence item={item} lang={lang} field={field} />
        {word !== null && sentence !== null && (
          <p lang={sentence.lang} className="text-sm text-muted-foreground">
            {sentence.text}
          </p>
        )}
      </>
    );
  }
  if (item.type === 'form') return <FormQuestion item={item} lang={lang} setup={setup} field={field} />;
  return (
    <>
      <Question gloss={sentence} isLarge />
      {field}
    </>
  );
}

function Hint({ text, lang }: { text: string; lang: Lang }) {
  return (
    <p className="mt-2 text-sm">
      <ExplainText text={text} lang={lang} />
    </p>
  );
}

export function TypedExercise(props: TypedExerciseProps) {
  const { task, lang, setup, isHinted, nudge, isAnswered, settled, onCheck, onHint, onReveal } = props;
  const { t } = useTranslation('session');
  const [text, setText] = useState('');
  const fieldRef = useRef<Field | null>(null);
  const noteId = useId();

  // The line is new on the page (the parent gives it a key), so the pen goes there.
  useEffect(() => {
    fieldRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (nudge !== null) fieldRef.current?.focus({ preventScroll: true });
  }, [nudge]);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (!isAnswered) onCheck(text);
  };

  const askHint = (): void => {
    onHint();
    fieldRef.current?.focus({ preventScroll: true });
  };

  const field = (
    <InkField
      kind={fieldKindOf(task, lang)}
      lang={lang}
      value={settled === null ? text : withoutStem(task, settled, lang)}
      onChange={setText}
      isLocked={isAnswered}
      fieldRef={fieldRef}
      describedBy={noteId}
    />
  );

  return (
    <form noValidate onSubmit={submit}>
      <QuestionOf task={task} lang={lang} setup={setup} field={field} />
      {!isAnswered && <LetterKeys lang={lang} fieldRef={fieldRef} onChange={setText} />}
      <div id={noteId} aria-live="polite">
        {!isAnswered && isHinted && <Hint text={hintText(task, { lang, explainIn: setup.explainIn, t })} lang={lang} />}
        {!isAnswered && nudge !== null && <NudgeText reason={nudge} lang={lang} />}
      </div>
      {!isAnswered && <AnswerActions canCheck isHinted={isHinted} onHint={askHint} onReveal={onReveal} />}
    </form>
  );
}
