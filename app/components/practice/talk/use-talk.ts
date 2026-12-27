import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react';

import { useAbortable } from '#app/components/model/hooks';
import { useTutorServices } from '#app/components/model/tutor-services';
import type { TalkLine } from '#app/lib/ai/contracts';
import type { TutorDraft, TutorTalk } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import { canSend, draftAfter, firstState, splitDraft, talkReducer, type TalkState } from './talk-state';

export type TalkAnchor = TutorDraft['anchor'];

const NO_LINES: readonly TalkLine[] = [];

export interface UseTalkOptions {
  anchor: TalkAnchor;
  /** The talk of a page that was closed. It goes on where it was. */
  draft: TutorDraft | null;
  /** The model is gone since this page was drawn. */
  onNoModel: () => void;
}

export interface RunningTalk {
  state: TalkState;
  /** null until the tutor has opened it. */
  talk: TutorTalk | null;
  write: (line: string) => void;
  send: () => void;
  /** After a problem: starts the model again, or sends the same line again. */
  goOn: () => void;
  finish: () => void;
}

/** One talk from its opening to its end. A tap starts it, so nothing is asked before. */
export function useTalk({ anchor, draft, onNoModel }: UseTalkOptions): RunningTalk {
  const { tutor, drafts } = useTutorServices();
  const [state, dispatch] = useReducer(talkReducer, draft?.lines ?? NO_LINES, firstState);
  const [talk, setTalk] = useState<TutorTalk | null>(null);
  const startedAt = useRef(draft?.startedAt ?? null);
  const nextSignal = useAbortable();

  /** Kept from the first line of the learner on: without one there is nothing to lose. */
  function keepDraft(lines: readonly TalkLine[]): void {
    startedAt.current ??= Date.now();
    drafts
      .write({ anchor, startedAt: startedAt.current, lines: [...lines] })
      .catch((cause: Error) => reportError(cause, { operation: 'talk-draft' }));
  }

  function dropDraft(): void {
    drafts.clear().catch((cause: Error) => reportError(cause, { operation: 'talk-draft' }));
  }

  async function open(signal: AbortSignal): Promise<void> {
    const goOnWith = draft === null ? undefined : { lines: splitDraft(draft.lines).answered };
    const opened = talk ?? (await tutor.openTalk(anchor, goOnWith));
    if (signal.aborted) return;
    if (opened === null) return onNoModel();
    setTalk(opened);
    const result = await opened.prepare(signal);
    if (signal.aborted) return;
    dispatch({ type: 'prepared', result, opening: opened.opening, used: [...opened.usedGoals()] });
  }

  function prepare(): void {
    const signal = nextSignal();
    dispatch({ type: 'prepare' });
    open(signal).catch((cause: Error) => {
      if (signal.aborted) return;
      reportError(cause, { operation: 'talk-prepare' });
      dispatch({ type: 'prepared', result: 'failed', opening: '', used: [] });
    });
  }

  async function ask(opened: TutorTalk, text: string): Promise<void> {
    const signal = nextSignal();
    try {
      const reply = await opened.say(text, signal);
      if (signal.aborted) return;
      dispatch({ type: 'replied', reply, used: [...opened.usedGoals()] });
      const lines = draftAfter(reply, opened.lines());
      if (lines === null) return dropDraft();
      if (lines !== 'as-it-is') keepDraft(lines);
    } catch (cause) {
      if (signal.aborted) return;
      reportError(cause, { operation: 'talk-say' });
      dispatch({ type: 'replied', reply: { state: 'problem', problem: 'failed' }, used: [...opened.usedGoals()] });
    }
  }

  function send(): void {
    if (talk === null || !canSend(state)) return;
    const text = state.line.trim();
    dispatch({ type: 'send' });
    // The line is kept before its answer, so a reload in the middle does not lose it.
    keepDraft([...talk.lines(), { who: 'learner', text }]);
    void ask(talk, text);
  }

  function goOn(): void {
    if (state.phase === 'preparing') return prepare();
    if (talk === null || state.pending === null) return;
    dispatch({ type: 'retry' });
    void ask(talk, state.pending);
  }

  /** An answer that is still on its way belongs to a talk that is over. */
  function finish(): void {
    nextSignal();
    dispatch({ type: 'finish' });
    dropDraft();
  }

  // Only the arrival on the page starts it. A new render must not open a second talk.
  const start = useEffectEvent(prepare);
  useEffect(() => start(), []);

  return { state, talk, write: (line) => dispatch({ type: 'write', line }), send, goOn, finish };
}
