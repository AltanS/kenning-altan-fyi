/** What stands under a line after the answer: both forms and the one rule behind them. No verdict on the learner. */
import { useState } from 'react';
import { Check, Pencil, ScrollText } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '#app/components/ui/sheet';
import { Button } from '#app/components/ui/button';
import type { ExplainLang, Lang } from '#app/lib/lang';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import type { Feedback, Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import { RuleBody } from '../course/rule-body';
import type { LearnerSetup } from '../learner/learner-setup';
import { titleFace } from '../own/title-face';
import { ExplainText } from '../text/explain-text';
import { Fill, quote, SLOT } from '../text/fill';
import { DiffText, Target } from '../text/target-text';
import { TextButton } from '../ui/text-link';
import { FormRows } from './form-rows';
import { formTable, type FormRow } from './form-table';
import type { Shown } from './session-state';
import { unitOf, type Task } from './task';

const HEAD = 'flex items-start gap-2.5 text-lg leading-snug font-semibold';

const isOwnUnit = (unit: Unit | null): boolean => unit !== null && ownPartOf(unit.id) !== null;

function RightHead({
  feedback,
  lang,
  isArticleUnchecked,
}: {
  feedback: Feedback;
  lang: Lang;
  isArticleUnchecked: boolean;
}) {
  const { t } = useTranslation('session');
  const almost = quote(t('almost', { answer: SLOT }), feedback.right);
  return (
    <>
      <p className={HEAD}>
        <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
        <span>
          {feedback.frame === 'right' ?
            t('right')
          : <Fill text={almost.text}>
              <Target lang={lang}>{almost.answer}</Target>
            </Fill>
          }
        </span>
      </p>
      {isArticleUnchecked && <p className="mt-2 max-w-[60ch]">{t('articleUnknown')}</p>}
    </>
  );
}

/** "You wrote okulda. Here it is okula." After "Show me" only the second half. */
function MissHead({ feedback, isChosen, lang }: { feedback: Feedback; isChosen: boolean; lang: Lang }) {
  const { t } = useTranslation('session');
  const given = quote(t(isChosen ? 'chose' : 'wrote', { given: SLOT }), feedback.given);
  const right = quote(t('here', { answer: SLOT }), feedback.right);
  return (
    <p className={HEAD}>
      <Pencil aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <span className="min-w-0 wrap-anywhere">
        {feedback.given !== '' && (
          <>
            <Fill text={given.text}>
              <Target lang={lang} className="font-medium">
                {given.answer}
              </Target>
            </Fill>{' '}
          </>
        )}
        <Fill text={right.text}>
          <Target lang={lang}>
            {feedback.diff.length > 1 && feedback.given !== '' ?
              <DiffText parts={feedback.diff} />
            : feedback.right}
          </Target>
        </Fill>
      </span>
    </p>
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

/** Opens in place: leaving the page here would lose the exercise that waits at the end. */
function RuleLink({ unit, lang, setup }: { unit: Unit; lang: Lang; setup: LearnerSetup }) {
  const { t } = useTranslation('session');
  const [isOpen, setIsOpen] = useState(false);
  const title = unit.title[setup.explainIn];
  return (
    <>
      <TextButton onClick={() => setIsOpen(true)}>
        <ScrollText aria-hidden="true" />
        {t('ruleLink', { title })}
      </TextButton>
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-lg">
          <SheetHeader className="pr-12">
            <SheetTitle className={cn('text-xl', titleFace(unit.id))}>{title}</SheetTitle>
            <SheetDescription className="sr-only">{unit.goal[setup.explainIn]}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            <RuleBody unit={unit} lang={lang} setup={setup} />
            <Button type="button" variant="outline" className="mt-6 h-11 w-full" onClick={() => setIsOpen(false)}>
              {t('closeRule')}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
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
  const term = 'text-xs text-muted-foreground';
  return (
    <dl className="mt-3 grid gap-3">
      <div>
        <dt className={term}>{t('yours')}</dt>
        <dd className="text-lg">
          <Target lang={lang}>{feedback.given}</Target>
        </dd>
      </div>
      <div>
        <dt className={term}>{t('written')}</dt>
        <dd className="text-lg">
          <Target lang={lang}>
            <DiffText parts={feedback.diff} />
          </Target>
        </dd>
      </div>
      {readBack !== null && (
        <div>
          <dt className={term}>{t('readsAs')}</dt>
          <dd lang={readBack.lang} className="text-lg">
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
  if (kind === 'right')
    return <RightHead feedback={feedback} lang={lang} isArticleUnchecked={shown.isArticleUnchecked} />;

  // The note of an item explains its key. Beside an unchecked answer it would read as a verdict.
  // In an own course it was written for a miss that has no name, so a named one is enough alone.
  const notes = isOwnUnit(unit) && feedback.say !== null ? [feedback.say] : [feedback.say, feedback.note];
  const why = kind === 'not-checked' ? [] : notes.filter((text) => text !== null);
  const isSentence = task.kind === 'exercise' && (task.item.type === 'translate' || task.item.type === 'order');
  const forms = kind === 'not-checked' ? null : rowsOf(task, feedback.right, content);
  const article = articleOf(task, feedback);
  return (
    <>
      {kind === 'not-checked' ?
        <p className={HEAD}>
          <Pencil aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          {t('notChecked')}
        </p>
      : <MissHead feedback={feedback} isChosen={task.kind === 'exercise' && task.item.type === 'choose'} lang={lang} />}
      {kind === 'not-checked' && (
        <p className="mt-2 max-w-[60ch]">{t(isSentence ? 'notCheckedBody' : 'notCheckedWord')}</p>
      )}
      {why.map((text) => (
        <p key={text} className="mt-2 max-w-[60ch]">
          <ExplainText text={text} lang={lang} />
        </p>
      ))}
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
    </>
  );
}
