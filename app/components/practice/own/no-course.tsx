import { CircleHelp } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { PANEL } from '#app/components/own-course/panel';
import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';
import { sectionPath } from '../plan/sections';
import { RuledLines } from '../ui/ruled';
import type { OwnCoursePage } from './use-own-course';

/** Instead of a page of a course that cannot be shown. */
export function NoCourse({ isUnreadable }: { isUnreadable: boolean }) {
  const { t } = useTranslation(['own', 'course']);
  return (
    <div className={cn('flex gap-4 p-5 sm:p-6', PANEL)}>
      <CircleHelp aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <h2 className="font-display text-[1.375rem] leading-tight font-semibold tracking-tight">{t(isUnreadable ? 'unreadableTitle' : 'goneTitle')}</h2>
        <p className="mt-2 max-w-[60ch] text-muted-foreground">{t(isUnreadable ? 'unreadableBody' : 'goneBody')}</p>
        <Button asChild variant="outline" className="mt-5 h-11 px-4">
          <Link to={sectionPath('talk')}>{t('course:back')}</Link>
        </Button>
      </div>
    </div>
  );
}

/** What stands on a page of a course until the course is there. */
export function CourseIsNotHere({ page }: { page: Exclude<OwnCoursePage, { state: 'here' }> | null }) {
  return page === null ? <RuledLines /> : <NoCourse isUnreadable={page.state === 'unreadable'} />;
}
