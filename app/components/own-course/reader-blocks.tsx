/** The pieces of a part to read: its rule, its mistakes, its words and its dialogue. The exercises are in `course-reader.tsx`. */
import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';
import { cn } from '#app/lib/utils';
import { ExplainText } from '../practice/text/explain-text';
import { InkedText, Target } from '../practice/text/target-text';
import { inPlace } from './in-place';
import { PANEL } from './panel';
import { BOX, INK } from './tones';

export interface Languages {
  lang: Lang;
  explainIn: ExplainLang;
}

export function Block({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn('mt-8', className)}>
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      {children}
    </section>
  );
}

/** Rows that belong together, in one box. */
const ROWS = cn('divide-y', PANEL);

const CELL = 'px-3 py-2 text-left align-baseline max-sm:max-w-56';

/** On a phone every row keeps to one line where it can, and a table that is too wide moves sideways in its own box. */
function RuleTable({ table, lang, explainIn }: Languages & { table: NonNullable<OwnPart['rule']['table']> }) {
  return (
    <div className={cn('mt-4 overflow-x-auto', PANEL)}>
      <table className="w-full border-collapse text-[0.9375rem] [overflow-wrap:break-word] max-sm:w-max max-sm:min-w-full">
        <thead>
          <tr lang={explainIn} className="border-b border-border-strong bg-surface-subtle">
            {inPlace(table.head).map(({ at, entry }) => (
              <th key={at} scope="col" className={`${CELL} text-xs font-medium text-muted-foreground`}>
                <ExplainText text={entry} lang={lang} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {inPlace(table.rows).map(({ at, entry: cells }) => (
            <tr key={at} className="border-b last:border-b-0">
              {inPlace(cells).map(({ at: column, entry: cell }) => (
                <td key={column} className={CELL}>
                  <Target lang={lang}>
                    <InkedText text={cell} />
                  </Target>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MixUp({ pair, lang, explainIn }: Languages & { pair: NonNullable<OwnPart['rule']['mixUp']> }) {
  const { t } = useTranslation('course');
  return (
    <Block title={t('confused')}>
      <div className="grid gap-3 sm:grid-cols-2">
        {inPlace([pair.one, pair.other]).map(({ at, entry: { target, meaning, says } }) => (
          <div key={at} className={cn('min-w-0 p-4', PANEL)}>
            <p lang={lang} className="font-mono text-xl">
              <InkedText text={target} />
            </p>
            <p lang={explainIn} className="mt-1 text-sm">
              {meaning}
            </p>
            <p lang={explainIn} className="text-sm text-muted-foreground">
              <ExplainText text={says} lang={lang} />
            </p>
          </div>
        ))}
      </div>
    </Block>
  );
}

const PAIR = 'grid items-baseline px-4 py-2.5 sm:grid-cols-2 sm:gap-x-6';

function Examples({ examples, lang, explainIn }: Languages & { examples: OwnPart['rule']['examples'] }) {
  const { t } = useTranslation('course');
  return (
    <Block title={t('examples')}>
      <ul className={ROWS}>
        {inPlace(examples).map(({ at, entry: { target, meaning } }) => (
          <li key={at} className={PAIR}>
            <span lang={lang}>
              <InkedText text={target} />
            </span>
            <span lang={explainIn} className="text-sm text-muted-foreground">
              {meaning}
            </span>
          </li>
        ))}
      </ul>
    </Block>
  );
}

export function Mistakes({ mistakes, lang, explainIn }: Languages & { mistakes: OwnPart['mistakes'] }) {
  const { t } = useTranslation('own');
  return (
    <Block title={t('afterMistake')}>
      <ul lang={explainIn} className={ROWS}>
        {mistakes.map(({ id, say }) => (
          <li key={id} className="px-4 py-2.5 text-sm">
            <ExplainText text={say} lang={lang} />
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** In two columns where its own box is wide enough, so it fits beside a rule card too. */
export function Words({ words, lang, explainIn, className }: Languages & { words: OwnPart['words']; className?: string }) {
  const { t } = useTranslation('own');
  if (words.length === 0) return null;
  return (
    <Block title={t('words')} className={className}>
      <div className={cn('@container px-4 py-1', PANEL)}>
        <ul className="@xl:columns-2 @xl:gap-x-8">
          {inPlace(words).map(({ at, entry: { word, meaning } }) => (
            <li key={at} className="grid break-inside-avoid grid-cols-2 gap-x-3 border-b py-2 text-sm last:border-b-0">
              <Target lang={lang}>{word}</Target>
              <span lang={explainIn}>{meaning}</span>
            </li>
          ))}
        </ul>
      </div>
    </Block>
  );
}

/** What the other person just said. The learner answers it. */
export function Before({ said, lang, explainIn }: Languages & { said: NonNullable<OwnItem['before']> }) {
  return (
    <p className="mt-1 text-sm">
      <span className="font-semibold">{said.who}:</span> <span lang={lang}>{said.text}</span>{' '}
      <span lang={explainIn} className="text-muted-foreground">
        {said.meaning}
      </span>
    </p>
  );
}

export function Dialogue({ dialogue, lang, explainIn }: Languages & { dialogue: NonNullable<OwnCourse['dialogue']> }) {
  const { t } = useTranslation('own');
  return (
    <Block title={t('dialogueTitle', { title: dialogue.title })}>
      <p lang={explainIn} className="mb-2 max-w-[60ch] text-sm">
        {dialogue.setting}
      </p>
      <ul className={ROWS}>
        {inPlace(dialogue.lines).map(({ at, entry: { who, text, meaning } }) => (
          <li key={at} className="px-4 py-2.5">
            <p className="text-xs font-semibold text-muted-foreground">{who}</p>
            <p lang={lang}>
              <InkedText text={text} />
            </p>
            <p lang={explainIn} className="text-sm text-muted-foreground">
              {meaning}
            </p>
          </li>
        ))}
      </ul>
    </Block>
  );
}

/** The rule itself has the dotted line and the book of every rule in the app. */
export function Rule({ rule, lang, explainIn }: Languages & { rule: OwnPart['rule'] }) {
  return (
    <>
      <div lang={explainIn} className={cn('mt-3 flex gap-3 rounded-xl p-4', BOX.hint)}>
        <BookOpen aria-hidden="true" className={cn('mt-1 size-4 shrink-0', INK.hint)} />
        <div className="min-w-0 max-w-[60ch]">
          <p className="font-semibold">
            <ExplainText text={rule.short} lang={lang} />
          </p>
          <div className="mt-2 grid gap-2 text-sm">
            {inPlace(rule.body.split(/\n{2,}/u)).map(({ at, entry }) => (
              <p key={at}>
                <ExplainText text={entry} lang={lang} />
              </p>
            ))}
          </div>
        </div>
      </div>
      {rule.table !== null && <RuleTable table={rule.table} lang={lang} explainIn={explainIn} />}
      {rule.mixUp !== null && <MixUp pair={rule.mixUp} lang={lang} explainIn={explainIn} />}
      <Examples examples={rule.examples} lang={lang} explainIn={explainIn} />
    </>
  );
}
