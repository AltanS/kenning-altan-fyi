import { CheckCheck, ChevronRight, CircleCheck, Info, RefreshCw, Sparkles, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { CoursePills } from '#app/components/own-course/course-pills';
import { PANEL } from '#app/components/own-course/panel';
import { Pill } from '#app/components/own-course/pill';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { CourseCard } from '#app/lib/shared-courses/contract';
import { sharedCoursePath } from '#app/lib/shared-courses/paths';
import type { Standing } from '#app/lib/shared-courses/standing';
import { cn } from '#app/lib/utils';
import { listedWords } from './writer-words';

const STANDINGS = {
  here: { key: 'here', icon: CircleCheck, tone: 'success' },
  older: { key: 'newVersion', icon: RefreshCw, tone: 'target' },
  other: { key: 'otherContent', icon: Info, tone: 'neutral' },
} as const;

function StandingPill({ standing }: { standing: keyof typeof STANDINGS }) {
  const { t } = useTranslation('shared');
  const { key, icon, tone } = STANDINGS[standing];
  return (
    <Pill tone={tone} icon={icon}>
      {t(key)}
    </Pill>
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
        className={cn(
          'group flex h-full flex-col p-4 transition-all duration-200 outline-none hover:border-target-border hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:p-5',
          PANEL,
        )}
      >
        <span className="flex items-start justify-between gap-3">
          <span lang={explainIn} className="min-w-0 text-lg leading-snug font-semibold break-words underline-offset-4 group-hover:underline">
            {title}
          </span>
          <ChevronRight aria-hidden="true" className="mt-1 size-4 shrink-0 text-muted-foreground" />
        </span>
        <CoursePills className="mt-2.5" lang={lang} level={level} explainIn={explainIn} parts={card.parts} exercises={card.exercises}>
          {standing !== 'absent' && <StandingPill standing={standing} />}
        </CoursePills>
        <span lang={explainIn} className="mt-3 line-clamp-3 text-sm break-words">
          <ExplainText text={goal} lang={lang} />
        </span>
        {/* At the foot, so two cards side by side end on the same line. */}
        <span className="mt-auto block pt-4">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t pt-3">
            <Pill tone="hint" icon={Sparkles}>
              {listedWords(card.writer, t)}
            </Pill>
            {card.readBy !== null && (
              <Pill tone="success" icon={CheckCheck}>
                {t('read')}
              </Pill>
            )}
            {card.rough && (
              <Pill tone="miss" icon={TriangleAlert}>
                {t('own:rough')}
              </Pill>
            )}
            <span className="min-w-0 text-xs break-words text-muted-foreground">
              {card.sharedBy === null ? t('noName') : t('by', { name: card.sharedBy })}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
