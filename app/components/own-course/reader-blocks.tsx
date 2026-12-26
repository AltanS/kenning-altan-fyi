/** The pieces of a part to read: its rule, its mistakes, its words and its dialogue. The exercises are in `course-reader.tsx`. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';
import { ExplainText } from '../practice/text/explain-text';
import { InkedText, Target } from '../practice/text/target-text';
import { inPlace } from './in-place';

export interface Languages {
  lang: Lang;
  explainIn: ExplainLang;
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h4 className="mb-2 text-sm font-semibold">{title}</h4>
      {children}
    </section>
  );
}

const CELL = 'px-2 py-2 text-left align-baseline first:pl-0 last:pr-0 max-sm:max-w-56';

/** On a phone every row keeps to one line where it can, and a table that is too wide moves sideways in its own box. */
function RuleTable({ table, lang, explainIn }: Languages & { table: NonNullable<OwnPart['rule']['table']> }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full border-collapse text-[0.9375rem] [overflow-wrap:break-word] max-sm:w-max max-sm:min-w-full">
        <thead>
          <tr lang={explainIn} className="border-b border-brand-ink">
            {inPlace(table.head).map(({ at, entry }) => (
              <th key={at} scope="col" className={`${CELL} text-xs font-medium text-muted-foreground`}>
                <ExplainText text={entry} lang={lang} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {inPlace(table.rows).map(({ at, entry: cells }) => (
            <tr key={at} className="border-b">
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
      <div className="grid border-y sm:grid-cols-2 sm:gap-x-6 sm:py-4">
        {inPlace([pair.one, pair.other]).map(({ at, entry: { target, meaning, says } }) => (
          <div key={at} className="py-4 not-first:border-t sm:py-0 sm:not-first:border-t-0">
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

const PAIR = 'grid items-baseline border-b py-2.5 sm:grid-cols-2 sm:gap-x-6';

function Examples({ examples, lang, explainIn }: Languages & { examples: OwnPart['rule']['examples'] }) {
  const { t } = useTranslation('course');
  return (
    <Block title={t('examples')}>
      <ul className="border-t">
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
      <ul lang={explainIn} className="border-t">
        {mistakes.map(({ id, say }) => (
          <li key={id} className="border-b py-2.5 text-sm">
            <ExplainText text={say} lang={lang} />
          </li>
        ))}
      </ul>
    </Block>
  );
}

export function Words({ words, lang, explainIn }: Languages & { words: OwnPart['words'] }) {
  const { t } = useTranslation('own');
  if (words.length === 0) return null;
  return (
    <Block title={t('words')}>
      <ul className="border-t sm:columns-2 sm:gap-x-6">
        {inPlace(words).map(({ at, entry: { word, meaning } }) => (
          <li key={at} className="grid break-inside-avoid grid-cols-2 gap-x-3 border-b py-2 text-sm">
            <Target lang={lang}>{word}</Target>
            <span lang={explainIn}>{meaning}</span>
          </li>
        ))}
      </ul>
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
      <ul className="border-t">
        {inPlace(dialogue.lines).map(({ at, entry: { who, text, meaning } }) => (
          <li key={at} className="border-b py-2">
            <p className="text-[0.8125rem] font-semibold">{who}</p>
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

export function Rule({ rule, lang, explainIn }: Languages & { rule: OwnPart['rule'] }) {
  return (
    <>
      <p lang={explainIn} className="mt-2 max-w-[60ch]">
        <ExplainText text={rule.short} lang={lang} />
      </p>
      <div lang={explainIn} className="mt-2 grid max-w-[60ch] gap-2 text-sm">
        {inPlace(rule.body.split(/\n{2,}/u)).map(({ at, entry }) => (
          <p key={at}>
            <ExplainText text={entry} lang={lang} />
          </p>
        ))}
      </div>
      {rule.table !== null && <RuleTable table={rule.table} lang={lang} explainIn={explainIn} />}
      {rule.mixUp !== null && <MixUp pair={rule.mixUp} lang={lang} explainIn={explainIn} />}
      <Examples examples={rule.examples} lang={lang} explainIn={explainIn} />
    </>
  );
}
