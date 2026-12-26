import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { CourseCard } from '#app/lib/shared-courses/contract';
import { hereOf } from '#app/lib/shared-courses/course-facts';
import { sharedCoursePath } from '#app/lib/shared-courses/paths';

/** One course of the list. `localVersion` is the version on this device, or null. */
export function ListRow({ card, localVersion }: { card: CourseCard; localVersion: number | null }) {
  const { t } = useTranslation(['shared', 'own']);
  const here = hereOf({ local: localVersion, offered: card.version });
  const size = t('size', { count: card.parts, level: card.level, items: card.exercises });
  const by = card.sharedBy === null ? t('noName') : t('by', { name: card.sharedBy });
  return (
    <li className="border-b">
      {/* The whole row is the link, so a thumb has all of it. */}
      <Link to={sharedCoursePath(card.id)} className="group block rounded-sm py-3.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 font-semibold break-words underline underline-offset-4 group-hover:no-underline">{card.title}</span>
          {here !== 'absent' && <span className="shrink-0 text-xs text-muted-foreground">{t(here === 'older' ? 'newVersion' : 'here')}</span>}
        </span>
        <span className="mt-0.5 block text-sm break-words">
          <ExplainText text={card.goal} lang={card.lang} />
        </span>
        <span className="mt-0.5 block text-xs break-words text-muted-foreground">
          {size}, {by}
        </span>
        {card.rough && <span className="mt-1 block text-xs">{t('own:rough')}</span>}
        {card.readBy !== null && (
          <span className="mt-1 flex items-center gap-2 text-xs">
            <Check aria-hidden="true" className="size-4 text-success" />
            {t('read')}
          </span>
        )}
      </Link>
    </li>
  );
}
