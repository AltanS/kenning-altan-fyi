/** The end of a talk: how much the learner wrote, and what can be done with it. */
import { useEffect, useRef, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { AskNotice, AskProblem } from '#app/components/model/ask-problem';
import type { ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { Button } from '#app/components/ui/button';
import { shownProblem } from './talk-problem';
import type { Better, TalkEndActions } from './use-talk-end';

export const TALK_LINK =
  'inline-flex min-h-11 items-center text-sm text-brand-ink underline underline-offset-4 hover:no-underline';

/** "Keep the talk", and in its place the way to the note. */
export function KeepTalk({ actions }: { actions: Pick<TalkEndActions, 'keptId' | 'keepTalk'> }) {
  const { t } = useTranslation('tutor');
  const { keptId, keepTalk } = actions;
  if (keptId === null) {
    return (
      <Button type="button" variant="outline" className="h-11 px-4" onClick={keepTalk}>
        {t('talk.keep')}
      </Button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      <output className="flex min-h-11 items-center gap-1.5 text-sm">
        <Check aria-hidden="true" className="size-4 text-success" />
        {t('talk.kept')}
      </output>
      <Link to={`/notes/${encodeURIComponent(keptId)}`} className={TALK_LINK}>
        {t('ask.open')}
      </Link>
    </span>
  );
}

interface BetterPartProps {
  better: Better;
  who: ModelWho;
  onAsk: () => void;
  onClose: () => void;
}

/** The button, and what stands in its place after the tap. A list of suggestions is a view of its own. */
function BetterPart({ better, who, onAsk, onClose }: BetterPartProps) {
  const { t } = useTranslation('tutor');
  const line = 'flex min-h-11 items-center text-sm max-sm:w-full';
  if (better === null) {
    return (
      <Button type="button" className="h-11 px-4 max-sm:w-full" onClick={onAsk}>
        {t('talk.better')}
      </Button>
    );
  }
  if (better === 'reading') return <output className={`${line} text-muted-foreground`}>{t('talk.reading')}</output>;
  switch (better.state) {
    case 'ok':
      return <output className={line}>{t('talk.nothing')}</output>;
    case 'problem':
      return (
        <div className="w-full">
          <AskProblem problem={shownProblem(better.problem)} who={who} onAgain={onAsk} onClose={onClose} />
        </div>
      );
    case 'no-model':
      return (
        <div className="w-full">
          <AskProblem problem="needs-key" who={who} onAgain={onAsk} onClose={onClose} />
        </div>
      );
    case 'refused':
    case 'not-offered':
      return (
        <div className="w-full">
          <AskNotice text={t('problem.refused')}>
            <QuietButton onClick={onAsk}>{t('problem.again')}</QuietButton>
          </AskNotice>
        </div>
      );
  }
}

export interface TalkEndProps {
  /** Lines the learner wrote. */
  count: number;
  /** The name of the language in the interface. */
  language: string;
  who: ModelWho;
  /** false: no line has an answer, so there is nothing to keep and nothing to read. */
  hasTalk: boolean;
  actions: TalkEndActions;
  onAgain: () => void;
  /** The goals of a scene. */
  children?: ReactNode;
}

export function TalkEnd({ count, language, who, hasTalk, actions, onAgain, children }: TalkEndProps) {
  const { t } = useTranslation(['tutor', 'talk']);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
    headRef.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <section className="mt-6 border-t border-brand-ink pt-5">
      <h3
        ref={headRef}
        tabIndex={-1}
        className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight outline-none"
      >
        {t('tutor:talk.lines', { count, language })}
      </h3>
      {hasTalk && actions.keptId === null && (
        <p className="mt-2 max-w-[60ch] text-sm text-muted-foreground">{t('tutor:talk.gone')}</p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        {hasTalk && (
          <>
            <BetterPart better={actions.better} who={who} onAsk={actions.askBetter} onClose={actions.closeBetter} />
            <KeepTalk actions={actions} />
          </>
        )}
        <Button type="button" variant="outline" className="h-11 px-4" onClick={onAgain}>
          {t('talk:again')}
        </Button>
      </div>
      {children}
    </section>
  );
}
