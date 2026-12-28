import { MessageCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { ExplainText } from '../../text/explain-text';
import { Target } from '../../text/target-text';

export interface SituationLineProps {
  item: Pick<ExerciseItem, 'before' | 'situation'>;
  lang: Lang;
  /** The language the situation is written in. */
  explainIn: ExplainLang;
}

function Said({
  before,
  lang,
  explainIn,
}: Omit<SituationLineProps, 'item'> & { before: NonNullable<ExerciseItem['before']> }) {
  return (
    <div>
      <p className="text-[0.8125rem] font-semibold">{before.who}</p>
      <p className="text-lg leading-snug wrap-anywhere">
        <Target lang={lang}>{before.text}</Target>
      </p>
      <p lang={explainIn} className="text-sm text-muted-foreground">
        {before.meaning[explainIn]}
      </p>
    </div>
  );
}

/**
 * What decides between two right sentences: what somebody has just said, and who saw what. It stands between the
 * task and the meaning.
 */
export function SituationLine({ item: { before, situation }, lang, explainIn }: SituationLineProps) {
  const { t } = useTranslation('session');
  if (before === undefined && situation === undefined) return null;
  return (
    <div className="mt-5 flex items-start gap-3 rounded-xl border bg-card p-4">
      <MessageCircle aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" />
      <div className="grid min-w-0 gap-2">
        {before !== undefined && <Said before={before} lang={lang} explainIn={explainIn} />}
        {situation !== undefined && (
          <p className="text-[0.9375rem]">
            <span className="text-muted-foreground">{t('situation')}</span>{' '}
            <span lang={explainIn}>
              <ExplainText text={situation[explainIn]} lang={lang} />
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
