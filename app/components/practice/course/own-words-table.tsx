import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { InkedText, Target } from '../text/target-text';
import { Section } from '../ui/section';
import type { OwnWordRow, StemChange } from './own-words';

function ChangeNote({ change }: { change: StemChange }) {
  const { t } = useTranslation('course');
  return (
    <span className="block text-xs text-muted-foreground">
      {change.kind === 'letter' ? t('stemChange', { from: change.from, to: change.to }) : t('stemMoves')}
    </span>
  );
}

/** The learner's own words in the form this rule is about. */
export function OwnWordsTable({ rows, lang }: { rows: readonly OwnWordRow[]; lang: Lang }) {
  const { t } = useTranslation('course');
  if (rows.length === 0) return null;
  return (
    <Section title={t('yourWords')}>
      <p className="mb-2 text-sm text-muted-foreground">{t('yourWordsBody')}</p>
      <table className="w-full border-collapse border-t text-[0.9375rem]">
        <thead className="sr-only">
          <tr>
            <th scope="col">{t('ownWord')}</th>
            <th scope="col">{t('ownForm')}</th>
            <th scope="col">{t('ownMeaning')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ id, lemma, form, gloss, change }) => (
            <tr key={id} className="border-b align-baseline">
              <td className="py-2 pr-2">
                <Target lang={lang}>{lemma}</Target>
              </td>
              <td className="px-2 py-2">
                <Target lang={lang}>
                  <InkedText text={form} />
                </Target>
              </td>
              <td className="py-2 pl-2">
                {gloss !== null && <span lang={gloss.lang}>{gloss.text}</span>}
                {change !== null && <ChangeNote change={change} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
