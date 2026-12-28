/** The rule card: one sentence, the table, what it is mixed up with, and examples. Used on its page and after a miss. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { plain, type Lang } from '#app/lib/lang';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import type { RuleTable, Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { withMeaning, type LearnerSetup } from '../learner/learner-setup';
import { ExplainParagraphs, ExplainText } from '../text/explain-text';
import { languageName } from '../text/language-name';
import { InkedText, Target } from '../text/target-text';
import { Section } from '../ui/section';
import { RuleBox } from './rule-box';
import { tableParts } from './table-parts';

const CELL = 'px-3 py-2.5 text-left align-baseline';
/** From this many columns on, a table of a phone is set tighter: a cut last column reads like another word. */
const WIDE = 4;

interface TableProps {
  table: RuleTable;
  /** Which columns to draw, by their place in the table. */
  columns: readonly number[];
  lang: Lang;
  explainIn: LearnerSetup['explainIn'];
}

function Table({ table, columns, lang, explainIn }: TableProps) {
  const isWide = table.head.length >= WIDE;
  const cellClass = cn(CELL, isWide && 'max-sm:px-1.5');
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border bg-card">
      <table className={cn('w-full border-collapse text-[0.9375rem]', isWide && 'max-sm:text-[0.8125rem]')}>
        <thead>
          <tr className="bg-surface-subtle">
            {columns.map((column) => (
              <th
                key={column}
                scope="col"
                lang={explainIn}
                className={cn(cellClass, 'text-xs font-semibold text-muted-foreground')}
              >
                <ExplainText text={table.head[column]?.[explainIn] ?? ''} lang={lang} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((cells) => (
            <tr key={cells.join('/')} className="border-t">
              {columns.map((column) => (
                <td key={column} className={cellClass}>
                  <Target lang={lang}>
                    <InkedText text={cells[column] ?? ''} />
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

/** Whole where there is room. In a narrow box, a table that is too wide stands there in parts, one under the other. */
function FittingTable({ table, lang, explainIn }: Omit<TableProps, 'columns'>) {
  const whole = (
    <Table table={table} columns={table.head.map((_, column) => column)} lang={lang} explainIn={explainIn} />
  );
  const parts = tableParts(table);
  if (parts.length < 2) return whole;
  return (
    <div className="@container">
      <div className="@max-xl:hidden">{whole}</div>
      <div className="@xl:hidden">
        {parts.map((columns) => (
          <Table key={columns.join('/')} table={table} columns={columns} lang={lang} explainIn={explainIn} />
        ))}
      </div>
    </div>
  );
}

export interface RuleBodyProps {
  unit: Unit;
  lang: Lang;
  setup: Pick<LearnerSetup, 'explainIn' | 'glossLang'>;
  /** The rule on the learner's own words. It stands between the rule and the examples. */
  ownWords?: ReactNode;
}

export function RuleBody({ unit, lang, setup, ownWords }: RuleBodyProps) {
  const { t, i18n } = useTranslation('course');
  const { explainIn, glossLang } = setup;
  const { rule } = unit;
  const contrast = rule.contrast[glossLang];
  const mix = withMeaning(rule.mix ?? [], setup);
  const examples = withMeaning(rule.examples, setup);
  // An own course compares whole sentences, and two of them do not fit side by side on a phone.
  const isStacked = ownPartOf(unit.id) !== null;
  return (
    <div>
      <RuleBox className="sm:p-5">
        <p lang={explainIn} className="text-xl leading-snug font-semibold tracking-tight text-balance">
          <ExplainText text={rule.short[explainIn]} lang={lang} />
        </p>
        <div lang={explainIn} className="mt-3 grid max-w-[60ch] gap-3">
          <ExplainParagraphs text={rule.body[explainIn]} lang={lang} />
        </div>
      </RuleBox>
      {rule.table !== undefined && <FittingTable table={rule.table} lang={lang} explainIn={explainIn} />}
      {mix.length > 0 && (
        <Section title={t('confused')}>
          <div className={cn('grid gap-3', isStacked ? 'sm:grid-cols-2' : 'grid-cols-2')}>
            {mix.map(({ entry: { target, says }, meaning }) => (
              <div key={plain(target)} className="min-w-0 rounded-xl border bg-surface-subtle p-4">
                <p lang={lang} className="font-mono text-xl font-medium wrap-anywhere">
                  <InkedText text={target} />
                </p>
                <p lang={meaning.lang} className="mt-1 text-sm">
                  {meaning.text}
                </p>
                <p lang={explainIn} className="text-sm text-muted-foreground">
                  <ExplainText text={says[explainIn]} lang={lang} />
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}
      {contrast !== undefined && (
        <Section title={t('contrast', { language: languageName(glossLang, i18n.language) })}>
          <div className="grid max-w-[60ch] gap-3">
            <ExplainParagraphs text={contrast[explainIn]} lang={lang} />
          </div>
        </Section>
      )}
      {ownWords}
      {examples.length > 0 && (
        <Section title={t('examples')}>
          <ul className="grid gap-2">
            {examples.map(({ entry: { target }, meaning }) => (
              <li key={target} className="rounded-lg border bg-surface-subtle px-4 py-3">
                <p lang={lang} className="font-mono text-lg wrap-anywhere">
                  <InkedText text={target} />
                </p>
                <p lang={meaning.lang} className="text-sm text-muted-foreground">
                  {meaning.text}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
