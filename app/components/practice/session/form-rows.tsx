import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { Fill, SLOT } from '../text/fill';
import { SlotTitle } from '../text/slot-title';
import { InkedText, Target } from '../text/target-text';
import type { FormRow } from './form-table';

/** The forms of one word, with the one that was asked for marked. */
export function FormRows({ rows, lemma, lang }: { rows: readonly FormRow[]; lemma: string; lang: Lang }) {
  const { t } = useTranslation('session');
  if (rows.length === 0) return null;
  return (
    <table className="mt-3 w-full border-collapse text-[0.9375rem]">
      <caption className="pb-1.5 text-left text-xs text-muted-foreground">
        <Fill text={t('formsOf', { word: SLOT })}>
          <Target lang={lang}>{lemma}</Target>
        </Fill>
      </caption>
      <tbody>
        {rows.map(({ slot, form, isAsked }) => (
          <tr
            key={slot ?? 'base'}
            aria-current={isAsked ? 'true' : undefined}
            className={cn('border-y', isAsked && 'bg-muted font-semibold')}
          >
            <td className="px-2 py-2">
              <Target lang={lang}>
                <InkedText text={form} />
              </Target>
            </td>
            <td className="px-2 py-2">{slot === null ? t('slot.inf') : <SlotTitle slot={slot} lang={lang} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
