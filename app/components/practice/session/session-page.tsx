/** The session: the exercise in its card, and beside it the rule and what is solved. At the end the result takes its place. */
import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#app/components/ui/alert-dialog';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { ownCourseOf, setupForCourse } from '../own/own-courses';
import { FOCAL_PANEL, Panel, WIDE_PAGE } from '../ui/panel';
import { RuledLines } from '../ui/ruled';
import { WeekEnd } from '../week/week-end';
import { CurrentLine } from './current-line';
import { EndCard, NothingHere, SessionFailed } from './end-card';
import { progressSegments } from './progress-segments';
import { railUnit } from './rail-unit';
import { backPathOf } from './request';
import { SessionBar } from './session-bar';
import { RuleCard, SolvedCard } from './session-rail';
import type { SessionRequest, StartedSession } from './start-session';
import { unitOf } from './task';
import { useLineInView } from './use-line-in-view';
import { useSession } from './use-session';
import { useStartedSession } from './use-started-session';
import { WrittenLines } from './written-lines';

function StopDialog({ isOpen, onClose, onStop }: { isOpen: boolean; onClose: () => void; onStop: () => void }) {
  const { t } = useTranslation('session');
  return (
    <AlertDialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('stopTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('stopBody')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">{t('stopStay')}</AlertDialogCancel>
          <AlertDialogAction className="h-11" onClick={onStop}>
            {t('stopConfirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** The exercise at the left and what goes with it at the right. On a phone it is one column. */
const SPLIT = 'grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(290px,0.85fr)]';

interface RunningProps {
  request: SessionRequest;
  started: StartedSession;
  setup: LearnerSetup;
  onMore: () => void;
}

function RunningSession({ request, started, setup, onMore }: RunningProps) {
  const { t } = useTranslation('session');
  const navigate = useNavigate();
  const session = useSession({ started, setup });
  const [isAsking, setIsAsking] = useState(false);
  const { state, entry, facts, isUnsaved } = session;
  const { queue, index, lines, cards, attempt } = state;
  const { week, words } = started;
  const backTo = backPathOf(request);
  const lineId = entry === null ? 'end' : `${entry.id}:${attempt}`;
  const isOver = entry === null;
  const isOwnPart = queue.some(({ task }) => ownPartOf(unitOf(task)?.id ?? '') !== null);
  const ofCourse = isOwnPart ? 'part' : 'unit';
  const byHand = words === null ? ofCourse : 'words';
  const practised = started.countsForDay ? 'day' : byHand;
  /** What was answered in this visit. */
  const written = lines.slice(started.lines.length);
  const unit = railUnit(state);
  const { lineRef, barRef } = useLineInView({
    lineId,
    isFirst: isOver || (index === 0 && attempt === 0),
    isAnswered: state.shown !== null,
  });
  // The end stands over the whole list, at the top of the page.
  useEffect(() => {
    if (isOver) globalThis.scrollTo({ top: 0 });
  }, [isOver]);

  /** Beside the exercise, and at the end over the full width. The end of the week has its own list, an empty page none. */
  const hasRail = !isOver || (lines.length > 0 && week === null);

  const leave = (): void => void navigate(backTo);
  const solved = (
    <WrittenLines
      lines={lines}
      cards={cards}
      today={started.day}
      lang={started.content.lang}
      newestId={written.at(-1)?.id ?? null}
      isFinal={facts !== null}
    />
  );
  const isAnswered = written.length > 0 || state.shown !== null;
  const stop = (): void => (isAnswered ? setIsAsking(true) : leave());

  return (
    <>
      <SessionBar
        barRef={barRef}
        segments={progressSegments({ before: started.done, queue, index, written })}
        onStop={isOver ? null : stop}
        backTo={backTo}
      />
      {/*
       * useLineInView moves the page. The browser, with its own idea of what to hold on to, would move it once more.
       * The room at the end of a phone lets the line move above the keyboard.
       */}
      <div className={cn(WIDE_PAGE, '[overflow-anchor:none]', isOver ? 'pb-8' : 'pb-[40vh] lg:pb-8')}>
        <h1 className="sr-only">{t('back')}</h1>
        <div className={cn(hasRail ? !isOver && SPLIT : 'mx-auto max-w-3xl')}>
          <section ref={lineRef} key={lineId} className="min-w-0 pt-5 md:pt-6">
            <div className={FOCAL_PANEL}>
              {isUnsaved && (
                <p
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-xl border border-dashed border-miss-border bg-miss-subtle p-3.5 text-sm"
                >
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-miss" />
                  {t('unsaved')}
                </p>
              )}
              {entry !== null && <CurrentLine session={session} entry={entry} started={started} setup={setup} />}
              {isOver && queue.length === 0 && <NothingHere request={request} />}
              {isOver && queue.length > 0 && facts === null && <RuledLines />}
              {isOver && facts !== null && week === null && (
                <EndCard
                  facts={words === null ? facts : { ...facts, hasMore: words.hasMore }}
                  practised={practised}
                  backTo={backTo}
                  onMore={onMore}
                />
              )}
              {isOver && facts !== null && week !== null && (
                <WeekEnd
                  week={week}
                  lines={written}
                  lang={started.content.lang}
                  content={started.content}
                  setup={setup}
                />
              )}
            </div>
          </section>
          {hasRail && (
            <aside className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4', isOver ? 'pt-4 md:pt-6' : 'lg:pt-6')}>
              {unit !== null && (
                <RuleCard
                  unit={unit}
                  lang={started.content.lang}
                  setup={setupForCourse(setup, ownCourseOf(started.content.own, unit))}
                />
              )}
              {isOver ?
                <Panel title={t('endPage')}>{solved}</Panel>
              : <SolvedCard count={lines.length} hasEarlier={started.lines.length > 0}>
                  {solved}
                </SolvedCard>
              }
            </aside>
          )}
        </div>
      </div>
      <StopDialog isOpen={isAsking} onClose={() => setIsAsking(false)} onStop={leave} />
    </>
  );
}

export interface SessionPageProps {
  request: SessionRequest;
  content: LanguageContent;
  setup: LearnerSetup;
  /** Opens a new page after this one. */
  onAgain: () => void;
}

export function SessionPage({ request, content, setup, onAgain }: SessionPageProps) {
  const { t } = useTranslation('session');
  const start = useStartedSession({ request, content, setup });
  if (start.state === 'ready')
    return <RunningSession request={request} started={start.started} setup={setup} onMore={onAgain} />;
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className={FOCAL_PANEL}>
        {start.state === 'failed' && <SessionFailed onRetry={onAgain} />}
        {start.state === 'loading' && (
          <div aria-live="polite">
            <span className="sr-only">{t('loading')}</span>
            <RuledLines />
          </div>
        )}
      </div>
    </div>
  );
}
