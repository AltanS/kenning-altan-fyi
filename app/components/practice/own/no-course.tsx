import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { RuledLines } from '../ui/ruled';
import type { OwnCoursePage } from './use-own-course';

/** Instead of a page of a course that cannot be shown. */
export function NoCourse({ isUnreadable }: { isUnreadable: boolean }) {
  const { t } = useTranslation(['own', 'course']);
  return (
    <>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">
        {t(isUnreadable ? 'unreadableTitle' : 'goneTitle')}
      </h2>
      <p className="mt-2 max-w-[60ch] text-muted-foreground">{t(isUnreadable ? 'unreadableBody' : 'goneBody')}</p>
      <Button asChild variant="outline" className="mt-5 h-11 px-4">
        <Link to="/practice">{t('course:back')}</Link>
      </Button>
    </>
  );
}

/** What stands on a page of a course until the course is there. */
export function CourseIsNotHere({ page }: { page: Exclude<OwnCoursePage, { state: 'here' }> | null }) {
  return page === null ? <RuledLines /> : <NoCourse isUnreadable={page.state === 'unreadable'} />;
}
