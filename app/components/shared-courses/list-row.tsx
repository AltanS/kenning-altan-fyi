import { Check, ChevronRight, Cpu, Info, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { CourseSize } from '#app/components/own-course/course-size';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { CourseCard } from '#app/lib/shared-courses/contract';
import { sharedCoursePath } from '#app/lib/shared-courses/paths';
import type { Standing } from '#app/lib/shared-courses/standing';
import { listedWords } from './writer-words';

const STANDINGS = {
  here: { key: 'here', icon: Check },
  older: { key: 'newVersion', icon: RefreshCw },
  other: { key: 'otherContent', icon: Info },
} as const;

const FACT = 'flex min-w-0 items-start gap-1.5';
const ICON = 'mt-px size-3.5 shrink-0';

function StandingMark({ standing }: { standing: keyof typeof STANDINGS }) {
  const { t } = useTranslation('shared');
  const { key, icon: Icon } = STANDINGS[standing];
  return (
    <span className="mt-2 flex items-start gap-1.5 text-xs font-medium">
      <Icon aria-hidden="true" className={ICON} />
      {t(key)}
    </span>
  );
}

/** One course of the list. `standing` says what of it is on this device. */
export function ListRow({ card, standing }: { card: CourseCard; standing: Standing['kind'] }) {
  const { t } = useTranslation(['shared', 'own', 'tutor']);
  const { title, goal, lang, level, explainIn } = card;
  return (
    <li>
      {/* The whole card is the link, so a thumb has all of it. */}
      <Link
        to={sharedCoursePath(card.id)}
        className="group block rounded-lg border bg-card p-4 shadow-sm transition-all duration-200 outline-none hover:border-brand-ink/40 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="flex items-start justify-between gap-3">
          <span lang={explainIn} className="min-w-0 text-lg leading-snug font-semibold break-words underline-offset-4 group-hover:underline">
            {title}
          </span>
          <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0" />
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">
          <CourseSize lang={lang} level={level} explainIn={explainIn} parts={card.parts} exercises={card.exercises} />
        </span>
        <span lang={explainIn} className="mt-2 line-clamp-3 text-sm break-words">
          <ExplainText text={goal} lang={lang} />
        </span>
        {standing !== 'absent' && <StandingMark standing={standing} />}
        <span className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
          <span className="min-w-0 break-words">{card.sharedBy === null ? t('noName') : t('by', { name: card.sharedBy })}</span>
          <span className={FACT}>
            <Cpu aria-hidden="true" className={ICON} />
            <span className="min-w-0 break-words">{listedWords(card.writer, t)}</span>
          </span>
          {card.readBy !== null && (
            <span className={FACT}>
              <Check aria-hidden="true" className={`${ICON} text-success`} />
              {t('read')}
            </span>
          )}
          {card.rough && (
            <span className={FACT}>
              <Info aria-hidden="true" className={ICON} />
              {t('own:rough')}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
