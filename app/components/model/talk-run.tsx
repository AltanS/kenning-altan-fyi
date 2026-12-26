import { useEffect, useEffectEvent, useReducer, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { TalkSession } from '#app/lib/ai/features/talk';
import { reportError } from '#app/lib/report-error';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import type { Scene } from '#app/lib/tutor/types';
import { useAbortable } from './hooks';
import { QuietButton } from './quiet-button';
import { INITIAL_TALK, talkReducer, type TalkProblem } from './talk-state';
import { GoalPhrases, Script, TalkEnd, TalkGoal, TalkOffer } from './talk-views';

const MAX_LINE = 300;

export interface TalkRunProps {
  scene: Scene;
  session: TalkSession;
  /** A second talk starts without the offer. */
  startsAtOnce: boolean;
  onAgain: () => void;
  children: ReactNode;
}

function Problem({ problem, onRetry }: { problem: TalkProblem; onRetry: () => void }) {
  const { t } = useTranslation('talk');
  return (
    <div>
      <output className="block text-sm text-muted-foreground">
        {problem === 'stopped' ? t('stopped') : t('explain:otherTab')}
      </output>
      <QuietButton onClick={onRetry}>{t('explain:tryAgain')}</QuietButton>
    </div>
  );
}

export function TalkRun({ scene, session, startsAtOnce, onAgain, children }: TalkRunProps) {
  const { t, i18n } = useTranslation('talk');
  const [state, dispatch] = useReducer(talkReducer, INITIAL_TALK);
  const [line, setLine] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const nextSignal = useAbortable();

  function start(): void {
    const signal = nextSignal();
    dispatch({ type: 'start' });
    session
      .prepare(signal)
      .then((result) => signal.aborted || dispatch({ type: 'prepared', result, opening: session.opening }))
      .catch((cause: Error) => {
        if (signal.aborted) return;
        reportError(cause, { operation: 'talk-prepare' });
        dispatch({ type: 'prepared', result: 'stopped', opening: session.opening });
      });
  }

  function say(text: string): void {
    const signal = nextSignal();
    session
      .say(text, signal)
      .then((reply) => signal.aborted || dispatch({ type: 'replied', reply, used: [...session.usedGoals()] }))
      .catch((cause: Error) => {
        if (signal.aborted) return;
        reportError(cause, { operation: 'talk-say' });
        dispatch({ type: 'replied', reply: { state: 'stopped' }, used: [...session.usedGoals()] });
      });
  }

  // Only the arrival of a session starts it, a new render must not prepare again.
  const startOnArrival = useEffectEvent(() => {
    if (startsAtOnce) start();
  });
  useEffect(() => startOnArrival(), []);

  useEffect(() => {
    if (state.entries.length > 1) newest.current?.scrollIntoView({ block: 'nearest' });
  }, [state.entries.length, state.isWaiting]);

  function send(event: FormEvent): void {
    event.preventDefault();
    const text = line.trim();
    if (text === '' || state.isWaiting) return;
    dispatch({ type: 'send', text });
    setLine('');
    say(text);
  }

  function retry(): void {
    if (state.pending === null) return;
    dispatch({ type: 'retry' });
    say(state.pending);
  }

  /** An answer that is still on its way belongs to a talk that is over. */
  function finish(): void {
    nextSignal();
    dispatch({ type: 'finish' });
  }

  if (state.phase === 'written') return children;
  if (state.phase === 'offer') {
    return (
      <TalkOffer
        scene={scene}
        unread={session.unread}
        onStart={start}
        onWritten={() => dispatch({ type: 'written' })}
      />
    );
  }
  if (state.phase === 'preparing') {
    return (
      <div>
        <TalkGoal scene={scene} unread={session.unread} />
        {state.problem === null && (
          <output className="block mt-4 text-sm text-muted-foreground">{t('explain:talkLoading')}</output>
        )}
        {state.problem !== null && <Problem problem={state.problem} onRetry={start} />}
      </div>
    );
  }

  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const language = localizedLanguageName({ code: scene.lang, uiLanguage });
  const useLine = (model: string) => {
    setLine(model);
    input.current?.focus();
  };
  return (
    <div className="space-y-5">
      <TalkGoal scene={scene} unread={session.unread} />
      <GoalPhrases scene={scene} used={state.used} onUse={useLine} />
      <Script scene={scene} entries={state.entries} isWaiting={state.isWaiting} />
      {state.problem !== null && <Problem problem={state.problem} onRetry={retry} />}
      <div ref={newest} />
      {state.phase === 'ended' && <TalkEnd scene={scene} used={state.used} onAgain={onAgain} />}
      {state.phase === 'talking' && (
        <div>
          <form onSubmit={send} className="flex items-end gap-2 border-t pt-3">
            <label className="min-w-0 flex-1 text-xs text-muted-foreground">
              {t('inputLabel', { language })}
              <Input
                ref={input}
                value={line}
                onChange={(event) => setLine(event.target.value)}
                lang={scene.lang}
                maxLength={MAX_LINE}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                className="mt-1 h-11 font-mono text-base text-foreground"
              />
            </label>
            <Button type="submit" className="min-h-11" disabled={state.isWaiting}>
              {t('send')}
            </Button>
          </form>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground tabular-nums">
              {t('turn', { n: Math.min(state.turns + 1, session.maxTurns), total: session.maxTurns })}
            </p>
            <QuietButton onClick={finish}>{t('finish')}</QuietButton>
          </div>
        </div>
      )}
    </div>
  );
}
