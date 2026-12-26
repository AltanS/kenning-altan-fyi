import { ChevronRight, ScrollText } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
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
    <div className="mt-4 border-t pt-4">
      <p className="text-xs text-muted-foreground">{t('ruleHere')}</p>
      {units.map((unit) => (
        <Link
          key={unit.id}
          to={`/practice/course/${unit.id}`}
          className="group flex min-h-11 items-center gap-2.5 text-sm"
        >
          <ScrollText className="size-4 shrink-0" aria-hidden="true" />
          <span className="underline underline-offset-4 group-hover:no-underline">{unit.title[explain]}</span>
          <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
