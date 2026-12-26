/** The session: one page that fills downward. The exercise is its last line, and at the end the result is its first. */
import { useEffect, useRef, useState } from 'react';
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
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { RuledLines } from '../ui/ruled';
import { Section } from '../ui/section';
import { CurrentLine } from './current-line';
import { EndCard, NothingHere, SessionFailed } from './end-card';
import { SessionBar } from './session-bar';
import type { SessionRequest, StartedSession } from './start-session';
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

interface LineInView {
  lineId: string;
  /** The first line of an empty page stays where it is. */
  isFirst: boolean;
  isOver: boolean;
}

/** Brings the new line to the top of the screen, under the bar. The end stands over the whole list, so it does not glide past it. */
function useLineInView({ lineId, isFirst, isOver }: LineInView) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (isFirst) return;
    const isStill = isOver || matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollIntoView({ block: 'start', behavior: isStill ? 'auto' : 'smooth' });
  }, [lineId, isFirst, isOver]);
  return ref;
}

interface RunningProps {
  started: StartedSession;
  content: LanguageContent;
  setup: LearnerSetup;
  onMore: () => void;
}

function RunningSession({ started, content, setup, onMore }: RunningProps) {
  const { t } = useTranslation('session');
  const navigate = useNavigate();
  const session = useSession({ started, content, setup });
  const [isAsking, setIsAsking] = useState(false);
  const { state, entry, facts, isUnsaved } = session;
  const { queue, index, lines, cards, attempt } = state;
  const lineId = entry === null ? 'end' : `${entry.id}:${attempt}`;
  const isOver = entry === null;
  const nowRef = useLineInView({ lineId, isFirst: lines.length === 0 && index === 0, isOver });

  const leave = (): void => void navigate('/practice');
  const written = (
    <WrittenLines
      lines={lines}
      cards={cards}
      today={started.day}
      lang={content.lang}
      firstNew={isOver ? lines.length : started.lines.length}
    />
  );
  const isAnswered = lines.length > started.lines.length || state.shown !== null;
  const stop = (): void => (isAnswered ? setIsAsking(true) : leave());

  return (
    <>
      <SessionBar done={index} total={queue.length} onStop={isOver ? null : stop} />
      <div className={cn('mx-auto w-full max-w-[44rem]', isOver ? 'pb-8' : 'pb-[40vh]')}>
        <h1 className="sr-only">{t('back')}</h1>
        {!isOver && written}
        <section ref={nowRef} key={lineId} className="scroll-mt-14 pt-6">
          {isUnsaved && (
            <p role="alert" className="mb-4 flex items-start gap-2 text-sm">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              {t('unsaved')}
            </p>
          )}
          {entry !== null && (
            <CurrentLine session={session} entry={entry} started={started} content={content} setup={setup} />
          )}
          {isOver && queue.length === 0 && <NothingHere />}
          {isOver && queue.length > 0 && facts === null && <RuledLines />}
          {isOver && facts !== null && <EndCard facts={facts} isUnit={!started.countsForDay} onMore={onMore} />}
        </section>
        {isOver && lines.length > 0 && <Section title={t('endPage')}>{written}</Section>}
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
    return <RunningSession started={start.started} content={content} setup={setup} onMore={onAgain} />;
  return (
    <div className="mx-auto w-full max-w-[44rem]">
      {start.state === 'failed' && <SessionFailed onRetry={onAgain} />}
      {start.state === 'loading' && (
        <div aria-live="polite">
          <span className="sr-only">{t('loading')}</span>
          <RuledLines />
        </div>
      )}
    </div>
  );
}
