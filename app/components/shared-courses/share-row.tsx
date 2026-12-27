/**
 * "Share with others" on the page of a course on this device: where it stands in the community, take back, and
 * the way into the share sheet.
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { TextButton } from '#app/components/practice/ui/text-link';
import { Button } from '#app/components/ui/button';
import { useEffectiveUserId } from '#app/hooks/use-effective-user-id';
import type { ShelfCourse } from '#app/lib/own-course/shelf';
import { coursesClient, type TakeBackProblem } from '#app/lib/shared-courses/client';
import { takeBackProblemKey } from '#app/lib/shared-courses/messages';
import { MINE_PATH, sharedCoursePath } from '#app/lib/shared-courses/paths';
import { sendActionOf, shareStandingOf, type ShareStanding } from '#app/lib/shared-courses/share-state';
import { useRequest } from './hooks';
import { ShareSheet } from './share-sheet';
import { ShareReason, ShareStateText } from './share-state-text';

const SEND_KEYS = { share: 'shareAction', again: 'shareAgain', new: 'shareNewSend', newer: 'shareReplace' } as const;
const NOT_SHARED: ShareStanding = { state: { kind: 'none' }, canTakeBack: false, lastName: null };

export function ShareRow({ shelfCourse }: { shelfCourse: ShelfCourse }) {
  const { t } = useTranslation('shared');
  const userId = useEffectiveUserId();
  const { id: courseId, version } = shelfCourse.course;
  const load = useCallback(() => coursesClient.mine({ userId: userId ?? 0 }), [userId]);
  const { value, reload } = useRequest(userId === null ? null : load);
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<TakeBackProblem | null>(null);

  const standing = userId === null ? NOT_SHARED : value?.ok === true ? shareStandingOf({ versions: value.value, courseId, localVersion: version }) : null;
  const action = standing === null ? null : sendActionOf(standing.state);

  async function takeBack(asUser: number): Promise<void> {
    setIsBusy(true);
    setProblem(null);
    const answer = await coursesClient.takeBack({ userId: asUser, courseId });
    setIsBusy(false);
    if (!answer.ok) setProblem(answer.problem);
    reload();
  }

  return (
    <div className="border-y py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-40">
          <p>{t('share')}</p>
          {standing !== null && <ShareStateText state={standing.state} />}
          {standing === null && value !== null && <p className="text-xs text-muted-foreground">{t('shareUnknown')}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {action !== null && (
            <Button variant="outline" className="h-11" aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
              {t(SEND_KEYS[action])}
            </Button>
          )}
          {standing?.canTakeBack === true && userId !== null && (
            <Button variant="outline" className="h-11" pending={isBusy} onClick={() => void takeBack(userId)}>
              {t('shareTakeBack')}
            </Button>
          )}
        </div>
      </div>
      {standing !== null && <ShareReason state={standing.state} />}
      {standing === null && value !== null && <TextButton onClick={reload}>{t('practice:tryAgain')}</TextButton>}
      {(standing?.state.kind === 'public' || standing?.state.kind === 'changed') && (
        <Link to={sharedCoursePath(courseId)} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">
          {t('sharePublicOpen')}
        </Link>
      )}
      {value?.ok === true && value.value.length > 0 && (
        <Link to={MINE_PATH} className="flex min-h-11 w-fit items-center text-sm underline underline-offset-4">
          {t('mineTitle')}
        </Link>
      )}
      {problem !== null && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {t(takeBackProblemKey(problem))}
        </p>
      )}
      <ShareSheet shelfCourse={shelfCourse} open={isOpen} onOpenChange={setIsOpen} lastName={standing?.lastName ?? null} onSent={reload} />
    </div>
  );
}
