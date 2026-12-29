/**
 * "My shared courses": everything that the account has sent in, where it stands, and the way to take it back.
 * It reads the server, so it also lists a course that this device does not hold any more.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { FaultLine } from '#app/components/own-course/fault-line';
import { PANEL } from '#app/components/own-course/panel';
import { LangPill, Pill } from '#app/components/own-course/pill';
import { sectionPath } from '#app/components/practice/plan/sections';
import { ContentLoading } from '#app/components/practice/ui/content-loading';
import { PageTitle } from '#app/components/practice/ui/page-title';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import { useMe } from '#app/hooks/use-me';
import { madeCoursePath } from '#app/lib/own-course/addresses';
import { coursesClient, type TakeBackProblem } from '#app/lib/shared-courses/client';
import { takeBackProblemKey } from '#app/lib/shared-courses/messages';
import { sharedByMe, stateOfVersion, type SharedByMe } from '#app/lib/shared-courses/mine';
import { SHARED_PATH, sharedCoursePath } from '#app/lib/shared-courses/paths';
import { sheetViewOf } from '#app/lib/shared-courses/share-state';
import { useLive } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import { AccountWays } from './account-ways';
import { useRequest, useShelf } from './hooks';
import { Notice } from './parts';
import { ShareReason, ShareStateText } from './share-state-text';

const ROW_LINK = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline';

export function MineScreen() {
  const { t } = useTranslation('shared');
  const me = useMe();
  const userId = useEffectiveUserId();
  const view = sheetViewOf({ isOpen: true, userId, meStatus: me.status });
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageTitle backTo={SHARED_PATH} backLabel={t('back')}>
        {t('mineTitle')}
      </PageTitle>
      {view === 'account' && (
        <div className={cn('mt-6 max-w-2xl pt-4', PANEL)}>
          <AccountWays />
        </div>
      )}
      {view === 'unsure' && (
        <Notice>
          <output>{t('offline')}</output>
        </Notice>
      )}
      {userId !== null && <Mine userId={userId} />}
    </div>
  );
}

function Mine({ userId }: { userId: number }) {
  const { t } = useTranslation('shared');
  const load = useCallback(() => coursesClient.mine({ userId }), [userId]);
  const { value, reload } = useRequest(load);
  const shelf = useShelf();
  const here = useLive(useCallback(() => shelf.list(), [shelf]), null);
  if (value === null || here === null) return <ContentLoading />;
  if (!value.ok) {
    return (
      <Notice>
        <output>{t(value.problem === 'offline' ? 'offline' : 'shareUnknown')}</output>
        <TextButton onClick={reload}>{t('practice:tryAgain')}</TextButton>
      </Notice>
    );
  }
  const courses = sharedByMe(value.value);
  if (courses.length === 0) {
    return (
      <Notice>
        <output className="text-base font-semibold">{t('mineEmpty')}</output>
        <Button asChild variant="outline" className="mt-1.5 h-11 px-4">
          <Link to={sectionPath('talk')}>{t('mineEmptyWay')}</Link>
        </Button>
      </Notice>
    );
  }
  return (
    <ul className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
      {courses.map((course) => (
        <MineRow key={course.id} course={course} userId={userId} isHere={[...here.courses, ...here.newerApp].some(({ id }) => id === course.id)} onTaken={reload} />
      ))}
    </ul>
  );
}

interface MineRowProps {
  course: SharedByMe;
  userId: number;
  /** This device holds the course. */
  isHere: boolean;
  onTaken: () => void;
}

function MineRow({ course, userId, isHere, onTaken }: MineRowProps) {
  const { t } = useTranslation('shared');
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<TakeBackProblem | null>(null);
  const isPublic = course.versions.some(({ state }) => state === 'public');
  const hasActions = isHere || isPublic || course.canTakeBack;

  async function takeBack(): Promise<void> {
    setIsBusy(true);
    setProblem(null);
    const answer = await coursesClient.takeBack({ userId, courseId: course.id });
    setIsBusy(false);
    if (!answer.ok) setProblem(answer.problem);
    if (answer.ok) onTaken();
  }

  return (
    <li className={cn('flex flex-col', PANEL)}>
      <div className="p-4 sm:p-5">
        <h3 className="text-lg leading-snug font-semibold break-words">{course.title}</h3>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <LangPill lang={course.lang} />
          <Pill tone="neutral" className="text-foreground">
            {course.level}
          </Pill>
        </div>
        <ul className="mt-4 grid gap-4">
          {course.versions.map((version) => (
            <li key={version.version}>
              <p className="text-sm font-medium tabular-nums">{t('mineVersion', { n: version.version })}</p>
              <ShareStateText state={stateOfVersion(version)} />
              <ShareReason state={stateOfVersion(version)} />
            </li>
          ))}
        </ul>
      </div>
      {problem !== null && <FaultLine className="mx-4 mt-0 mb-4 sm:mx-5">{t(takeBackProblemKey(problem))}</FaultLine>}
      {/* At the foot, so two cards side by side end on the same line. */}
      {hasActions && (
        <div className="mt-auto flex flex-wrap items-center gap-x-5 border-t px-4 py-2 sm:px-5">
          {isHere && (
            <Link to={madeCoursePath(course.id)} className={ROW_LINK}>
              {t('open')}
            </Link>
          )}
          {isPublic && (
            <Link to={sharedCoursePath(course.id)} className={ROW_LINK}>
              {t(isHere ? 'sharePublicOpen' : 'mineBring')}
            </Link>
          )}
          {course.canTakeBack && (
            <Button variant="outline" className="ml-auto h-11" pending={isBusy} onClick={() => void takeBack()}>
              {t('shareTakeBack')}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
