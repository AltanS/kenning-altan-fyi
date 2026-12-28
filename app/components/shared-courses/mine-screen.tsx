/**
 * "My shared courses": everything that the account has sent in, where it stands, and the way to take it back.
 * It reads the server, so it also lists a course that this device does not hold any more.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { FaultLine } from '#app/components/own-course/fault-line';
import { PANEL } from '#app/components/own-course/panel';
import { languageName } from '#app/components/practice/text/language-name';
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
    <div className="mx-auto w-full max-w-[42rem]">
      <PageTitle backTo={SHARED_PATH} backLabel={t('back')}>
        {t('mineTitle')}
      </PageTitle>
      {view === 'account' && (
        <div className={cn('mt-6 pt-4', PANEL)}>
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
          <Link to="/practice">{t('mineEmptyWay')}</Link>
        </Button>
      </Notice>
    );
  }
  return (
    <ul className="mt-6 grid gap-3">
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
  const { t, i18n } = useTranslation('shared');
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
    <li className={PANEL}>
      <div className="px-4 pt-4">
        <h3 className="text-lg leading-snug font-semibold break-words">{course.title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {languageName(course.lang, i18n.language)}, {course.level}
        </p>
        <ul className="mt-3 divide-y border-t">
          {course.versions.map((version) => (
            <li key={version.version} className="py-3">
              <p className="text-sm font-medium tabular-nums">{t('mineVersion', { n: version.version })}</p>
              <ShareStateText state={stateOfVersion(version)} />
              <ShareReason state={stateOfVersion(version)} />
            </li>
          ))}
        </ul>
      </div>
      {hasActions && (
        <div className="flex flex-wrap items-center gap-x-5 border-t px-4 py-2">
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
      {problem !== null && <FaultLine className="mt-0 px-4 pb-3">{t(takeBackProblemKey(problem))}</FaultLine>}
    </li>
  );
}
