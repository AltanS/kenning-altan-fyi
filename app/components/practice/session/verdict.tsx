/** What stands under a line after the answer: both forms and the one rule behind them. No verdict on the learner. */
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { CircleCheck, CircleHelp, CircleX, Eye, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import type { Feedback, Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { ExplainText } from '../text/explain-text';
import { Fill, quote, SLOT } from '../text/fill';
import { DiffText, InkedText, Target } from '../text/target-text';
import { TONE_BOX, TONE_INK, type Tone } from '../ui/tones';
import { FormRows } from './form-rows';
import { formTable, type FormRow } from './form-table';
import type { LetterSlip } from './letter-slip';
import { RuleLink } from './rule-link';
import type { Shown } from './session-state';
import { unitOf, type Task } from './task';

const isOwnUnit = (unit: Unit | null): boolean => unit !== null && ownPartOf(unit.id) !== null;

interface Look {
  tone: Tone;
  icon: LucideIcon;
}

/** Asking for the answer is no miss, so it wears the colour of a hint. Beside an unchecked answer nothing says a verdict. */
const LOOKS = {
  right: { tone: 'success', icon: CircleCheck },
  miss: { tone: 'miss', icon: CircleX },
  revealed: { tone: 'hint', icon: Eye },
  'not-checked': { tone: 'neutral', icon: CircleHelp },
} as const satisfies Record<Shown['kind'], Look>;

/** The box of a verdict: its sign at the left, and everything that belongs to it in one column beside the sign. */
function VerdictBox({ kind, children }: { kind: Shown['kind']; children: ReactNode }) {
  const { tone, icon: Icon } = LOOKS[kind];
  return (
    <div className={cn('flex items-start gap-3 rounded-xl p-4 shadow-xs', TONE_BOX[tone])}>
      <Icon aria-hidden="true" className={cn('mt-0.5 size-5.5 shrink-0', TONE_INK[tone])} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const HEAD = 'text-lg leading-snug font-semibold wrap-anywhere';

function RightHead({ shown, lang }: { shown: Shown; lang: Lang }) {
  const { t } = useTranslation('session');
  const { feedback, letters, isArticleUnchecked } = shown;
  const almost = quote(t('almost', { answer: SLOT }), letters?.right ?? feedback.right);
  return (
    <>
      <p className={HEAD}>
        {feedback.frame === 'right' ?
          t('right')
        : <Fill text={almost.text}>
            <Target lang={lang}>
              <InkedText text={almost.answer} />
            </Target>
          </Fill>
        }
      </p>
      {letters !== null && <Sentences texts={letterTexts(letters, t)} lang={lang} />}
      {isArticleUnchecked && <p className="mt-2 max-w-[60ch]">{t('articleUnknown')}</p>}
    </>
  );
}

function Sentences({ texts, lang }: { texts: readonly string[]; lang: Lang }) {
  return texts.map((text) => (
    <p key={text} className="mt-2 max-w-[60ch]">
      <ExplainText text={text} lang={lang} />
    </p>
  ));
}

/** ExplainText draws what stands in braces as a word of the learned language. */
const cited = (text: string): string => `{${text}}`;

/** "It is written with ü, not u." One short sentence for each letter. */
function letterTexts({ letters }: LetterSlip, t: TFunction<'session'>): string[] {
  const texts = letters.map(({ right, given }) => {
    if (given === '') return t('letterMissing', { right: cited(right) });
    if (right === '') return t('letterExtra', { given: cited(given) });
    return t('letterOther', { right: cited(right), given: cited(given) });
  });
  return [...new Set(texts)];
}

/** "You wrote okulda." quietly, and below it the right form in a box of its own. After "Show me" only the right form. */
function MissHead({ shown, task, lang }: { shown: Shown; task: Task; lang: Lang }) {
  const { t } = useTranslation('session');
  const { feedback, letters } = shown;
  const isChosen = task.kind === 'exercise' && task.item.type === 'choose';
  const given = quote(t(isChosen ? 'chose' : 'wrote', { given: SLOT }), feedback.given);
  const isWholeWord = feedback.diff.length <= 1 || feedback.given === '';
  const right = letters?.right ?? feedback.right;
  return (
    <>
      {feedback.given !== '' && (
        <p className="mb-1.5 text-muted-foreground wrap-anywhere">
          <Fill text={given.text}>
            <Target lang={lang}>{given.answer}</Target>
          </Fill>
        </p>
      )}
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="font-semibold">{t(/\s/u.test(right) ? 'rightAnswer' : 'rightForm')}</span>{' '}
        <Target
          lang={lang}
          className="rounded-md border border-border-strong bg-card px-2.5 py-1 text-lg leading-snug font-bold wrap-anywhere shadow-xs"
        >
          {letters === null && !isWholeWord ?
            <DiffText parts={feedback.diff} />
          : <InkedText text={right} />}
        </Target>
      </p>
    </>
  );
}

/** The word was right and its article was not. That is the whole lesson, so it is said. */
function articleOf(task: Task, feedback: Feedback): string | null {
  if (task.kind !== 'recall' || task.word.article === null || feedback.diff.length !== 2 || feedback.given === '')
    return null;
  const [article, noun] = feedback.diff;
  return article?.isChanged === true && noun?.isChanged === false ? task.word.article : null;
}

function rowsOf(task: Task, right: string, content: LanguageContent): { lemma: string; rows: FormRow[] } | null {
  if (task.kind !== 'exercise') return null;
  const { item } = task;
  if (item.type === 'form')
    return { lemma: item.lemma, rows: formTable({ word: content.wordOf(item.lemma), slot: item.slot, answer: right }) };
  const lemma = item.type === 'gap' ? (task.word?.lemma ?? item.cue) : undefined;
  return lemma === undefined ? null : (
      { lemma, rows: formTable({ word: content.wordOf(lemma), slot: null, answer: right }) }
    );
}

function Compare({
  feedback,
  lang,
  readBack,
}: {
  feedback: Feedback;
  lang: Lang;
  readBack: { text: string; lang: ExplainLang | Lang } | null;
}) {
  const { t } = useTranslation('session');
  const term = 'text-xs font-semibold text-muted-foreground';
  return (
    <dl className="mt-3 grid gap-3 rounded-lg border bg-card p-3.5">
      <div>
        <dt className={term}>{t('yours')}</dt>
        <dd className="text-lg wrap-anywhere">
          <Target lang={lang}>{feedback.given}</Target>
        </dd>
      </div>
      <div>
        <dt className={term}>{t('written')}</dt>
        <dd className="text-lg wrap-anywhere">
          <Target lang={lang}>
            <DiffText parts={feedback.diff} />
          </Target>
        </dd>
      </div>
      {readBack !== null && (
        <div>
          <dt className={term}>{t('readsAs')}</dt>
          <dd lang={readBack.lang} className="text-lg wrap-anywhere">
            {readBack.text}
          </dd>
        </div>
      )}
    </dl>
  );
}

export interface VerdictProps {
  shown: Shown;
  task: Task;
  content: LanguageContent;
  setup: LearnerSetup;
  /** The learner's sentence, read back by the translator of this device. null when there is none. */
  readBack: { text: string; lang: Lang } | null;
}

export function VerdictNote({ shown, task, content, setup, readBack }: VerdictProps) {
  const { t } = useTranslation('session');
  const { lang } = content;
  const { feedback, kind } = shown;
  const unit = unitOf(task);
  if (kind === 'right') {
    return (
      <VerdictBox kind={kind}>
        <RightHead shown={shown} lang={lang} />
      </VerdictBox>
    );
  }

  // The note of an item explains its key. Beside an unchecked answer it would read as a verdict.
  // In an own course it was written for a miss that has no name, so a named one is enough alone.
  const notes = isOwnUnit(unit) && feedback.say !== null ? [feedback.say] : [feedback.say, feedback.note];
  const reasons = kind === 'not-checked' ? [] : notes.filter((text) => text !== null);
  const why = shown.letters === null ? reasons : letterTexts(shown.letters, t);
  const isSentence = task.kind === 'exercise' && (task.item.type === 'translate' || task.item.type === 'order');
  const hasForms = kind !== 'not-checked' && shown.letters === null;
  const forms = hasForms ? rowsOf(task, feedback.right, content) : null;
  const article = articleOf(task, feedback);
  return (
    <VerdictBox kind={kind}>
      {kind === 'not-checked' ?
        <>
          <p className={HEAD}>{t('notChecked')}</p>
          <p className="mt-1 max-w-[60ch]">{t(isSentence ? 'notCheckedBody' : 'notCheckedWord')}</p>
        </>
      : <MissHead shown={shown} task={task} lang={lang} />}
      <Sentences texts={why} lang={lang} />
      {article !== null && (
        <p className="mt-2 max-w-[60ch]">
          <Fill text={t('articleOnly', { article: SLOT })}>
            <Target lang={lang} className="font-semibold">
              {article}
            </Target>
          </Fill>
        </p>
      )}
      {kind === 'not-checked' && <Compare feedback={feedback} lang={lang} readBack={readBack} />}
      {unit !== null && feedback.linkToRule && <RuleLink unit={unit} lang={lang} setup={setup} />}
      {forms !== null && <FormRows rows={forms.rows} lemma={forms.lemma} lang={lang} />}
    </VerdictBox>
  );
}
