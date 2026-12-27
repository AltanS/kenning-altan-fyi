import { Check, Cpu } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { CourseCard } from '#app/lib/shared-courses/contract';
import { sharedCoursePath } from '#app/lib/shared-courses/paths';
import type { Standing } from '#app/lib/shared-courses/standing';
import { listedWords } from './writer-words';

const STANDING_KEYS = { here: 'here', older: 'newVersion', other: 'otherContent' } as const;

/** One course of the list. `standing` says what of it is on this device. */
export function ListRow({ card, standing }: { card: CourseCard; standing: Standing['kind'] }) {
  const { t } = useTranslation(['shared', 'own', 'tutor']);
  const size = t('size', { count: card.parts, level: card.level, items: card.exercises });
  const by = card.sharedBy === null ? t('noName') : t('by', { name: card.sharedBy });
  return (
    <li className="border-b">
      {/* The whole row is the link, so a thumb has all of it. */}
      <Link to={sharedCoursePath(card.id)} className="group block rounded-sm py-3.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 font-semibold break-words underline underline-offset-4 group-hover:no-underline">{card.title}</span>
          {standing !== 'absent' && <span className="shrink-0 text-xs text-muted-foreground">{t(STANDING_KEYS[standing])}</span>}
        </span>
        <span className="mt-0.5 block text-sm break-words">
          <ExplainText text={card.goal} lang={card.lang} />
        </span>
        <span className="mt-0.5 block text-xs break-words text-muted-foreground">
          {size}, {by}
        </span>
        <span className="mt-1 flex items-center gap-1.5 text-xs">
          <Cpu aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{listedWords(card.writer, t)}</span>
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
