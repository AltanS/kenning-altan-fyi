import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { ContentLoading } from '#app/components/practice/ui/content-loading';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { useIsOffline } from '#app/hooks/use-is-offline';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { coursesClient, type CourseProblem } from '#app/lib/shared-courses/client';
import type { PublicCourse } from '#app/lib/shared-courses/contract';
import { madeCoursePath } from '#app/lib/own-course/addresses';
import { SHARED_PATH } from '#app/lib/shared-courses/paths';
import { StoreError } from '#app/lib/store/store-error';
import { useLive } from '#app/lib/store/use-live';
import { AddAction } from './add-action';
import { CourseBody } from './course-body';
import { CourseClaims } from '#app/components/own-course/course-claims';
import { useRequest, useShelf } from './hooks';
import { BackTitle, Notice } from './parts';
import { ReportSheet } from './report-sheet';
/** The course on this device, or that it cannot be read. */
type Local = { isReadable: true; found: ShelfCourse | null } | { isReadable: false };

function useLocalCourse(courseId: string): Local | null {
  const shelf = useShelf();
  const read = useCallback(async (): Promise<Local> => {
    try {
      return { isReadable: true, found: await shelf.get(courseId) };
    } catch (cause) {
      if (cause instanceof StoreError && cause.kind === 'course-invalid') return { isReadable: false };
      throw cause;
    }
  }, [shelf, courseId]);
  return useLive(read, null);
}

export function SharedCourseScreen({ courseId }: { courseId: string }) {
  const { t } = useTranslation('shared');
  const load = useCallback(() => coursesClient.get(courseId), [courseId]);
  const { value, reload } = useRequest(load);
  const local = useLocalCourse(courseId);
  const back = { backTo: SHARED_PATH, backLabel: t('back') };

  if (value?.ok === true && local !== null) return <Found found={value.value} local={local} />;
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      <BackTitle {...back}>{(local?.isReadable === true ? local.found?.course.title : null) ?? t('title')}</BackTitle>
      {(value === null || (value.ok && local === null)) && <ContentLoading />}
      {value?.ok === false && <CourseProblemNotice problem={value.problem} here={local?.isReadable === true ? local.found : null} onRetry={reload} />}
    </div>
  );
}

function CourseProblemNotice({ problem, here, onRetry }: { problem: CourseProblem; here: ShelfCourse | null; onRetry: () => void }) {
  const { t } = useTranslation('shared');
  const isOffline = useIsOffline() || problem === 'offline';
  const isGone = problem === 'not-found' && !isOffline;
  const isBad = problem === 'bad-course' && !isOffline;
  const text = isOffline ? 'courseOffline' : isGone ? 'gone' : isBad ? 'badCourse' : 'courseFailed';
  return (
    <Notice>
      <output>{t(text)}</output>
      {isGone && here !== null && <p className="text-muted-foreground">{t('goneHere')}</p>}
      {!isGone && <TextButton onClick={onRetry}>{t('practice:tryAgain')}</TextButton>}
      {here !== null && (
        <Button asChild variant="outline" className="h-11">
          <Link to={madeCoursePath(here.course.id)}>{t('open')}</Link>
        </Button>
      )}
    </Notice>
  );
}

function Found({ found, local }: { found: PublicCourse; local: Local }) {
  const { t } = useTranslation(['shared', 'own']);
  const [isReporting, setIsReporting] = useState(false);
  const { course, sharedBy, readBy, rough } = found;
  return (
    <div className="mx-auto w-full max-w-[42rem]">
      <BackTitle backTo={SHARED_PATH} backLabel={t('back')}>
        {course.title}
      </BackTitle>
      <p className="mt-3 max-w-[60ch] text-[1.0625rem] break-words">
        <ExplainText text={course.goal} lang={course.lang} />
      </p>
      {sharedBy !== null && <p className="mt-3 text-sm break-words">{t('own:courseBy', { name: sharedBy })}</p>}
      <CourseClaims course={course} isMadeHere={false} readBy={readBy} rough={rough} />
      {local.isReadable ?
        <AddAction course={course} here={local.found} />
      : <Notice>
          <output>{t('unreadableHere')}</output>
        </Notice>
      }
      <CourseBody found={found} />
      <TextButton className="mt-4" aria-haspopup="dialog" onClick={() => setIsReporting(true)}>
        {t('report')}
      </TextButton>
      <ReportSheet course={course} exercise={null} open={isReporting} onOpenChange={setIsReporting} />
    </div>
  );
}
