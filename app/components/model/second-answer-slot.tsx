import { useEffect, useState } from 'react';

import { HAS_SECOND_ANSWER } from '#app/lib/ai/in-build';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useAbortable, useAfter } from './hooks';
import { secondState, SecondAnswerView, type SecondState } from './second-answer-view';
import { useModelServices } from './services';

export interface SecondAnswerSlotProps {
  text: string;
  from: Lang;
  to: Lang;
  /** The text of the first answer, which stays on the screen in every case. */
  first: string;
}

/** A longer text is asked only after a tap, it takes the model a while. */
export const ASKS_BY_ITSELF = 600;
const WAIT_MS = 150;

function SecondAnswer({ text, from, to, first }: SecondAnswerSlotProps) {
  const { canSecond, getTranslator } = useModelServices();
  const nextSignal = useAbortable();
  const [isPossible, setPossible] = useState(false);
  const [isAsked, setAsked] = useState(text.length <= ASKS_BY_ITSELF);
  const [state, setState] = useState<SecondState>({ kind: 'none' });

  useEffect(() => {
    let isCurrent = true;
    canSecond(from, to)
      .then((possible) => isCurrent && setPossible(possible))
      .catch((cause: Error) => reportError(cause, { operation: 'second-answer-open' }));
    return () => {
      isCurrent = false;
    };
  }, [canSecond, from, to]);

  useEffect(() => {
    if (!isPossible) return;
    if (!isAsked) {
      setState({ kind: 'offered' });
      return;
    }
    const signal = nextSignal();
    setState({ kind: 'writing' });
    getTranslator()
      .second({ text, from, to, first, signal })
      .then((answer) => signal.aborted || setState(secondState(answer)))
      .catch((cause: Error) => {
        if (signal.aborted) return;
        reportError(cause, { operation: 'second-answer' });
        setState({ kind: 'none' });
      });
  }, [isPossible, isAsked, getTranslator, nextSignal, text, from, to, first]);

  const isWaitingShown = useAfter(state.kind === 'writing', WAIT_MS);
  return <SecondAnswerView state={state} to={to} isWaitingShown={isWaitingShown} onAsk={() => setAsked(true)} />;
}

/** The labelled second translation under the first answer. */
export function SecondAnswerSlot(props: SecondAnswerSlotProps) {
  if (!HAS_SECOND_ANSWER) return null;
  // New words are a new question: the old run ends and nothing of its answer stays.
  return <SecondAnswer key={JSON.stringify([props.from, props.to, props.text, props.first])} {...props} />;
}
