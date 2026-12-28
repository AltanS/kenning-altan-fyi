import { BookOpen } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { UnitRow } from '#app/components/page/unit-link';
import { useLexicon } from '#app/components/page/use-lexicon';
import { useCourse, useExplainLang } from '#app/components/page/use-unit-title';
import type { Lang } from '#app/lib/lang';
import { rulesInLine } from '#app/lib/page/rules-in-line';

/** "A rule in this sentence", with the way to its card. */
export function RuleLinks({ text, lang }: { text: string; lang: Lang }) {
  const { t } = useTranslation('translate');
  const lexicon = useLexicon();
  const course = useCourse(lang);
  const explain = useExplainLang();
  const units = useMemo(
    () =>
      lexicon === undefined || lexicon === null || course === null ?
        []
      : rulesInLine({ text, lang, lexicon, units: course.units }),
    [text, lang, lexicon, course],
  );
  if (units.length === 0) return null;
  return (
    <div className="rounded-xl border border-dotted border-hint-border bg-hint-subtle px-4 pt-3 pb-1">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-hint">
        <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
        {t('ruleHere')}
      </p>
      {units.map((unit) => (
        <UnitRow key={unit.id} unitId={unit.id} title={unit.title[explain]} />
      ))}
    </div>
  );
}
