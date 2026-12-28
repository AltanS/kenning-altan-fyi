/** The exercises one writes: the word, the gap, the form, the sentence. */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import type { FormItem, GapItem, NudgeReason } from '#app/lib/tutor/types';
import { pickGloss, type LearnerSetup, type ShownGloss } from '../../learner/learner-setup';
import { SlotTitle } from '../../text/slot-title';
import { Target } from '../../text/target-text';
import { GuessMark } from '../../ui/guess-mark';
import type { AnswerTask } from '../check-answer';
import type { WordContext, WordView } from '../task';
import { isAskedInSentence, splitGap } from '../word-view';
import { AnswerActions } from './actions';
import { CueLine } from './cue-line';
import { HintLine } from './hint-line';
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

/** A sentence of the learned language with the field where the word is missing. It is the only blank on the page. */
function SentenceWithField({
  before,
  after,
  lang,
  children,
}: {
  before: string;
  after: string;
  lang: Lang;
  children: ReactNode;
}) {
  return (
    <p lang={lang} className="mt-2 text-[1.375rem] leading-[2.75rem]">
      {before}
      <span className="whitespace-nowrap">{children}</span>
      {after}
    </p>
  );
}

/** What the sentence with the field says, so that a word with many meanings has one. */
function SentenceMeaning({ gloss }: { gloss: ShownGloss | null }) {
  if (gloss === null) return null;
  return (
    <p lang={gloss.lang} className="mt-0.5 text-muted-foreground">
      {gloss.text}
    </p>
  );
}

/** The sentence for a noun that is asked with its article. "Der der Kaffee" would be wrong in it, so it holds no field. */
function ExampleSentence({ context: { before, after, gloss }, lang }: { context: WordContext; lang: Lang }) {
  return (
    <div className="mt-3">
      <p lang={lang}>
        {before}
        …
        {after}
      </p>
      {gloss !== null && (
        <p lang={gloss.lang} className="text-sm text-muted-foreground">
          {gloss.text}
        </p>
      )}
    </div>
  );
}

/** The word in the learner's language. Its sentence comes with it only when the word stands there in its basic form. */
function RecallQuestion({ word, lang, field }: { word: WordView; lang: Lang; field: ReactNode }) {
  const { context, lemma } = word;
  const sentence = context !== null && context.form === lemma ? context : null;
  if (sentence === null || !isAskedInSentence(word)) {
    return (
      <>
        <WordQuestion word={word} />
        {sentence !== null && <ExampleSentence context={sentence} lang={lang} />}
        {field}
      </>
    );
  }
  return (
    <>
      <WordQuestion word={word} />
      <SentenceWithField before={sentence.before} after={sentence.after} lang={lang}>
        {field}
      </SentenceWithField>
      <SentenceMeaning gloss={sentence.gloss} />
    </>
  );
}

function GapSentence({ item, lang, field }: { item: GapItem; lang: Lang; field: ReactNode }) {
  const { before, after } = splitGap(item.sentence);
  const mode = resolveAnswerMode(item, lang);
  const isStemPrinted = mode.mode === 'ending';
  return (
    <>
      <SentenceWithField before={before} after={after} lang={lang}>
        {isStemPrinted && <span className="font-mono font-medium">{mode.stem}</span>}
        {field}
      </SentenceWithField>
      {!isStemPrinted && item.cue !== undefined && <CueLine cue={item.cue} isLetter={item.open === true} lang={lang} />}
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
  const { t } = useTranslation('session');
  const gloss = pickGloss(item.gloss, setup);
  const mode = resolveAnswerMode(item, lang);
  return (
    <>
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2.5">
        <Target lang={lang} className="text-2xl leading-snug font-semibold tracking-tight">
          {item.lemma}
        </Target>
        {gloss !== null && (
          <span lang={gloss.lang} className="text-muted-foreground">
            {gloss.text}
          </span>
        )}
      </p>
      <p className="mt-1.5 text-lg leading-snug">
        <span className="text-base text-muted-foreground">{t('askedForm')}</span>{' '}
        <span className="font-semibold">
          <SlotTitle slot={item.slot} lang={lang} />
        </span>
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
  if (task.kind === 'recall') return isAskedInSentence(task.word) ? 'gap' : 'line';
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
  if (task.kind === 'recall') return <RecallQuestion word={task.word} lang={lang} field={field} />;
  const { item, word } = task;
  const sentence = pickGloss(item.gloss, setup);
  if (item.type === 'gap') {
    return (
      <>
        {word === null ?
          <Question gloss={sentence} isLarge={false} />
        : <WordQuestion word={word} />}
        <GapSentence item={item} lang={lang} field={field} />
        {word !== null && <SentenceMeaning gloss={sentence} />}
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
      {!isAnswered && <LetterKeys lang={lang} fieldRef={fieldRef} />}
      <div id={noteId} aria-live="polite">
        {!isAnswered && isHinted && (
          <HintLine text={hintText(task, { lang, explainIn: setup.explainIn, t })} lang={lang} />
        )}
        {!isAnswered && nudge !== null && <NudgeText reason={nudge} lang={lang} explainIn={setup.explainIn} />}
      </div>
      {!isAnswered && <AnswerActions canCheck isHinted={isHinted} onHint={askHint} onReveal={onReveal} />}
    </form>
  );
}
