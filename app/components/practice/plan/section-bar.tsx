/** The four parts of Practice, always at the same place. Each one is a link, so the way back works as everywhere. */
import { useTranslation } from 'react-i18next';

import { practiceSubItems } from '#app/components/app-sidebar';
import { Link } from '#app/components/link';
import { cn } from '#app/lib/utils';
import type { SectionId } from './sections';

export function SectionBar({ current }: { current: SectionId }) {
  const { t } = useTranslation('practice');
  return (
    <nav aria-label={t('section.label')} className="mb-4 md:hidden">
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {practiceSubItems.map(({ id, labelKey, to, icon: Icon }) => {
          const isCurrent = id === current;
          return (
            <li key={id} className="min-w-0">
              <Link
                to={to}
                aria-current={isCurrent ? 'page' : undefined}
                className={cn(
                  'flex h-full min-h-11 items-center justify-center gap-1.5 rounded-xl border px-1.5 py-2 text-center text-sm leading-tight outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  isCurrent ?
                    'border-target bg-target-subtle font-semibold text-target shadow-xs'
                  : 'bg-card font-medium text-muted-foreground hover:border-target hover:text-foreground',
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0">{t(labelKey)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
