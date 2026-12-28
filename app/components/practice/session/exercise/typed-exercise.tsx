/** The exercises one writes: the word, the gap, the form, the sentence. The question stands above, the blank below it. */
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { WholeWord } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import type { FormItem, GapItem, NudgeReason } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { pickGloss, type LearnerSetup } from '../../learner/learner-setup';
import { SlotTitle } from '../../text/slot-title';
import { Target } from '../../text/target-text';
import type { AnswerTask } from '../check-answer';
import type { WordContext, WordView } from '../task';
import { isAskedInSentence, splitGap } from '../word-view';
import { AnswerActions } from './actions';
import { AnswerStage } from './answer-stage';
import { CueLine } from './cue-line';
import { HintLine } from './hint-line';
import { hintText } from './hint-text';
import { InkField, type InkKind } from './ink-field';
import { LetterKeys, type Field } from './letter-keys';
import { LETTERS } from './letters';
import { NudgeText } from './nudge-text';
import type { Outcome } from './outcome';
import { PromptBlock, SentencePrompt, WordPrompt } from './prompt-block';

export interface TypedExerciseProps {
  task: AnswerTask;
  lang: Lang;
  setup: LearnerSetup;
  isHinted: boolean;
  nudge: NudgeReason | null;
  /** null while the learner writes. After that the field is locked and the buttons make room for the verdict. */
  outcome: Outcome | null;
  /** The whole word or sentence that stays on the line once the answer is in. null leaves the field as it is. */
  settled: string | null;
  onCheck: (typed: string) => void;
  onHint: () => void;
  onReveal: () => void;
}

/** The sentence of a word, when it stands there in its basic form. */
function sentenceOf({ context, lemma }: WordView): WordContext | null {
  return context !== null && context.form === lemma ? context : null;
}

/** The word in the learner's language, with its sentence. */
function RecallPrompt({ word, lang }: { word: WordView; lang: Lang }) {
  const sentence = sentenceOf(word);
  return (
    <WordPrompt word={word} sentence={sentence?.gloss ?? null}>
      {/* "Der der Kaffee" would be wrong in the sentence of a noun with an article, so that one holds no field. */}
      {sentence !== null && !isAskedInSentence(word) && (
        <p lang={lang} className="mt-2.5 font-mono text-lg leading-snug wrap-anywhere">
          {sentence.before}…{sentence.after}
        </p>
      )}
    </WordPrompt>
  );
}

function FormPrompt({ item, lang, setup }: { item: FormItem; lang: Lang; setup: LearnerSetup }) {
  const { t } = useTranslation('session');
  const gloss = pickGloss(item.gloss, setup);
  return (
    <PromptBlock label={t('theWord')} icon={WholeWord}>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <Target lang={lang} className="text-3xl leading-tight font-bold tracking-tight wrap-anywhere">
          {item.lemma}
        </Target>
        {gloss !== null && (
          <span lang={gloss.lang} className="text-lg text-muted-foreground">
            {gloss.text}
          </span>
        )}
      </p>
      <p className="mt-2 text-lg leading-snug">
        <span className="text-base text-muted-foreground">{t('askedForm')}</span>{' '}
        <span className="font-semibold">
          <SlotTitle slot={item.slot} lang={lang} />
        </span>
      </p>
    </PromptBlock>
  );
}

function PromptOf({ task, lang, setup }: Pick<TypedExerciseProps, 'task' | 'lang' | 'setup'>) {
  if (task.kind === 'recall') return <RecallPrompt word={task.word} lang={lang} />;
  const { item, word } = task;
  if (item.type === 'form') return <FormPrompt item={item} lang={lang} setup={setup} />;
  const sentence = pickGloss(item.gloss, setup);
  const isWordInSentence = item.type === 'gap' && word !== null;
  return isWordInSentence ? <WordPrompt word={word} sentence={sentence} /> : <SentencePrompt gloss={sentence} />;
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
    <p lang={lang} className="mt-3 font-mono text-xl leading-[3.25rem] font-medium wrap-anywhere sm:text-[1.375rem]">
      {before}
      <span className="whitespace-nowrap">{children}</span>
      {after}
    </p>
  );
}

function GapSentence({ item, lang, field }: { item: GapItem; lang: Lang; field: ReactNode }) {
  const { before, after } = splitGap(item.sentence);
  const mode = resolveAnswerMode(item, lang);
  const isStemPrinted = mode.mode === 'ending';
  return (
    <>
      <SentenceWithField before={before} after={after} lang={lang}>
        {isStemPrinted && mode.stem}
        {field}
      </SentenceWithField>
      {!isStemPrinted && item.cue !== undefined && <CueLine cue={item.cue} isLetter={item.open === true} lang={lang} />}
    </>
  );
}

/** The blank, in the sentence or after the stem that it belongs to. */
function AnswerOf({ task, lang, field }: Pick<TypedExerciseProps, 'task' | 'lang'> & { field: ReactNode }) {
  if (task.kind === 'recall') {
    const { context } = task.word;
    if (context === null || !isAskedInSentence(task.word)) return field;
    return (
      <SentenceWithField before={context.before} after={context.after} lang={lang}>
        {field}
      </SentenceWithField>
    );
  }
  const { item } = task;
  if (item.type === 'gap') return <GapSentence item={item} lang={lang} field={field} />;
  const mode = item.type === 'form' ? resolveAnswerMode(item, lang) : null;
  if (mode?.mode !== 'ending') return field;
  return (
    <SentenceWithField before="" after="" lang={lang}>
      {mode.stem}
      {field}
    </SentenceWithField>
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

export function TypedExercise(props: TypedExerciseProps) {
  const { task, lang, setup, isHinted, nudge, outcome, settled, onCheck, onHint, onReveal } = props;
  const { t } = useTranslation('session');
  const [text, setText] = useState('');
  const fieldRef = useRef<Field | null>(null);
  const noteId = useId();
  const isAnswered = outcome !== null;
  const kind = fieldKindOf(task, lang);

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
      kind={kind}
      lang={lang}
      value={settled === null ? text : withoutStem(task, settled, lang)}
      onChange={setText}
      outcome={outcome}
      fieldRef={fieldRef}
      describedBy={noteId}
    />
  );

  return (
    <form noValidate onSubmit={submit}>
      <PromptOf task={task} lang={lang} setup={setup} />
      <AnswerStage lang={lang} cue={!isAnswered && kind === 'gap' ? t('fillBlank') : undefined}>
        <AnswerOf task={task} lang={lang} field={field} />
        {!isAnswered && (
          <div
            className={cn(
              'mt-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2',
              // Without letters only the note is left, and a phone has no Enter key to speak of.
              LETTERS[lang].length === 0 && 'max-md:hidden',
            )}
          >
            <LetterKeys lang={lang} fieldRef={fieldRef} />
            <span className="ml-auto text-xs text-muted-foreground max-md:hidden">{t('enterToCheck')}</span>
          </div>
        )}
      </AnswerStage>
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
