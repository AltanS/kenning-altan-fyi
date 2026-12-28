import { useCallback, useState } from 'react';
import { Flag } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { GeneratedMarker } from '#app/components/generated-marker';
import { Link } from '#app/components/link';
import { CourseClaimsPanel } from '#app/components/own-course/course-claims';
import { CoursePills } from '#app/components/own-course/course-pills';
import { FOCAL_PANEL, PANEL, SPLIT } from '#app/components/own-course/panel';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { ContentLoading } from '#app/components/practice/ui/content-loading';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { useIsOffline } from '#app/hooks/use-is-offline';
import { markOf } from '#app/lib/own-course/copy';
import type { OwnCourse } from '#app/lib/own-course/format';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { coursesClient, type CourseProblem } from '#app/lib/shared-courses/client';
import type { PublicCourse } from '#app/lib/shared-courses/contract';
import { madeCoursePath } from '#app/lib/own-course/addresses';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { SHARED_PATH } from '#app/lib/shared-courses/paths';
import { standingOf, type Standing } from '#app/lib/shared-courses/standing';
import { StoreError } from '#app/lib/store/store-error';
import { useLive } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import { AddAction } from './add-action';
import { CourseBody, VersionFacts } from './course-body';
import { useRequest, useShelf } from './hooks';
import { BackTitle, Notice } from './parts';
import { ReportSheet } from './report-sheet';

/** The course on this device, or that it cannot be read. */
type Local =
  /** `standing` is null until the course of the community is there. */
  | { isReadable: true; found: ShelfCourse | null; standing: Standing | null }
  | { isReadable: false };

function useLocalCourse({ courseId, offered }: { courseId: string; offered: OwnCourse | null }): Local | null {
  const shelf = useShelf();
  const read = useCallback(async (): Promise<Local> => {
    try {
      const found = await shelf.get(courseId);
      return { isReadable: true, found, standing: offered === null ? null : await standingOf(shelf, markOf(offered)) };
    } catch (cause) {
      if (cause instanceof StoreError && cause.kind === 'course-newer-app') return { isReadable: false };
      throw cause;
    }
  }, [shelf, courseId, offered]);
  return useLive(read, null);
}

export function SharedCourseScreen({ courseId }: { courseId: string }) {
  const { t } = useTranslation('shared');
  const load = useCallback(() => coursesClient.get(courseId), [courseId]);
  const { value, reload } = useRequest(load);
  const local = useLocalCourse({ courseId, offered: value?.ok === true ? value.value.course : null });
  const back = { backTo: SHARED_PATH, backLabel: t('back') };
  const standing = local?.isReadable === true ? local.standing : null;

  if (value?.ok === true && (standing !== null || local?.isReadable === false)) return <Found found={value.value} standing={standing} />;
  return (
    <div className="mx-auto w-full max-w-5xl">
      <BackTitle {...back}>{(local?.isReadable === true ? local.found?.course.title : null) ?? t('title')}</BackTitle>
      {(value === null || value.ok) && <ContentLoading />}
      {value?.ok === false && <CourseProblemNotice problem={value.problem} here={local?.isReadable === true ? local.found : null} onRetry={reload} />}
    </div>
  );
}

const PROBLEM_KEYS = {
  offline: 'courseOffline',
  'not-found': 'gone',
  'bad-course': 'badCourse',
  'newer-app': 'newerApp',
  failed: 'courseFailed',
  'signed-out': 'courseFailed',
  'other-account': 'courseFailed',
  outdated: 'courseFailed',
  'too-fast': 'courseFailed',
} as const satisfies Record<CourseProblem, string>;

function CourseProblemNotice({ problem, here, onRetry }: { problem: CourseProblem; here: ShelfCourse | null; onRetry: () => void }) {
  const { t } = useTranslation('shared');
  const isOffline = useIsOffline() || problem === 'offline';
  const isGone = problem === 'not-found' && !isOffline;
  const text = isOffline ? 'courseOffline' : PROBLEM_KEYS[problem];
  // Only the next version of the app can read it, and asking again does not bring that.
  const isWorthAsking = !isGone && problem !== 'newer-app';
  return (
    <Notice>
      <output>{t(text)}</output>
      {isGone && here !== null && <p className="text-muted-foreground">{t('goneHere')}</p>}
      {isWorthAsking && <TextButton onClick={onRetry}>{t('practice:tryAgain')}</TextButton>}
      {here !== null && (
        <Button asChild variant="outline" className="h-11">
          <Link to={madeCoursePath(here.course.id)}>{t('open')}</Link>
        </Button>
      )}
    </Notice>
  );
}

/** `standing` is null when the course here cannot be read. */
function Found({ found, standing }: { found: PublicCourse; standing: Standing | null }) {
  const { t } = useTranslation(['shared', 'own']);
  const [isReporting, setIsReporting] = useState(false);
  const { course, sharedBy, readBy, rough } = found;
  const { parts, items } = courseCounts(course);
  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <header className={cn('p-5 sm:p-6', FOCAL_PANEL)}>
        <BackTitle backTo={SHARED_PATH} backLabel={t('back')} lang={course.explainIn}>
          {course.title}
        </BackTitle>
        <p lang={course.explainIn} className="mt-2 max-w-[60ch] text-[1.0625rem] break-words">
          <ExplainText text={course.goal} lang={course.lang} />
        </p>
        <CoursePills className="mt-4" lang={course.lang} level={course.level} explainIn={course.explainIn} parts={parts} exercises={items}>
          <GeneratedMarker />
        </CoursePills>
        {sharedBy !== null && <p className="mt-1 text-sm break-words">{t('own:courseBy', { name: sharedBy })}</p>}
      </header>
      <div className={SPLIT}>
        {/* On a phone the right column is not there (`contents`): the button comes first, then the course, then the rest. */}
        <div className="contents lg:sticky lg:top-6 lg:order-last lg:grid lg:grid-cols-[minmax(0,1fr)] lg:gap-4">
          {standing === null ?
            <Notice className="mt-0">
              <output>{t('unreadableHere')}</output>
            </Notice>
          : <AddAction course={course} standing={standing} />}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 max-lg:order-last">
            <CourseClaimsPanel course={course} isMadeHere={false} readBy={readBy} rough={rough} />
            <VersionFacts found={found} />
            <div className={cn('px-4 py-1', PANEL)}>
              <TextButton aria-haspopup="dialog" onClick={() => setIsReporting(true)}>
                <Flag aria-hidden="true" />
                {t('report')}
              </TextButton>
            </div>
          </div>
        </div>
        <CourseBody course={course} />
      </div>
      <ReportSheet course={course} exercise={null} open={isReporting} onOpenChange={setIsReporting} />
    </div>
  );
}
