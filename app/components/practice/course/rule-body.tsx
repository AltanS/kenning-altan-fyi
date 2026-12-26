/** The rule card: one sentence, the table, what it is mixed up with, and examples. Used on its page and after a miss. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { plain, type Lang } from '#app/lib/lang';
import type { RuleTable, Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { pickGloss, type LearnerSetup } from '../learner/learner-setup';
import { ExplainParagraphs, ExplainText } from '../text/explain-text';
import { languageName } from '../text/language-name';
import { InkedText, Target } from '../text/target-text';
import { Section } from '../ui/section';

const CELL = 'px-2 py-2 text-left align-baseline first:pl-0 last:pr-0';
/** From this many columns on, a table of a phone is set tighter: a cut last column reads like another word. */
const WIDE = 4;

function Table({ table, lang, explainIn }: { table: RuleTable; lang: Lang; explainIn: LearnerSetup['explainIn'] }) {
  const isWide = table.head.length >= WIDE;
  const cellClass = cn(CELL, isWide && 'max-sm:px-1');
  return (
    <div className="mt-4 overflow-x-auto">
      <table className={cn('w-full border-collapse text-[0.9375rem]', isWide && 'max-sm:text-[0.8125rem]')}>
        <thead>
          <tr className="border-b border-brand-ink">
            {table.head.map((head) => (
              <th key={head.en} scope="col" className={cn(cellClass, 'text-xs font-medium text-muted-foreground')}>
                {head[explainIn]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((cells) => (
            <tr key={cells.join('/')} className="border-b">
              {cells.map((cell, index) => (
                <td key={table.head[index]?.en} className={cellClass}>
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
  return (
    <div>
      <p className="text-[1.375rem] leading-snug font-semibold tracking-tight text-balance">
        <ExplainText text={rule.short[explainIn]} lang={lang} />
      </p>
      <div className="mt-3 grid max-w-[60ch] gap-3">
        <ExplainParagraphs text={rule.body[explainIn]} lang={lang} />
      </div>
      {rule.table !== undefined && <Table table={rule.table} lang={lang} explainIn={explainIn} />}
      {rule.mix !== undefined && (
        <Section title={t('confused')}>
          <div className="grid grid-cols-2 gap-x-6 border-y py-4">
            {rule.mix.map(({ target, gloss, says }) => {
              const meaning = pickGloss(gloss, setup);
              return (
                <div key={plain(target)}>
                  <p lang={lang} className="font-mono text-xl">
                    <InkedText text={target} />
                  </p>
                  {meaning !== null && (
                    <p lang={meaning.lang} className="mt-1 text-sm">
                      {meaning.text}
                    </p>
                  )}
                  <p className="text-sm text-muted-foreground">
                    <ExplainText text={says[explainIn]} lang={lang} />
                  </p>
                </div>
              );
            })}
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
      {rule.examples.length > 0 && (
        <Section title={t('examples')}>
          <ul className="border-t">
            {rule.examples.map(({ target, gloss }) => {
              const meaning = pickGloss(gloss, setup);
              return (
                <li key={target} className="border-b py-3">
                  <p lang={lang} className="text-lg">
                    <InkedText text={target} />
                  </p>
                  {meaning !== null && (
                    <p lang={meaning.lang} className="text-sm text-muted-foreground">
                      {meaning.text}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}
