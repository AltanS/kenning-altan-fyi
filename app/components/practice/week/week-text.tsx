/** One short text of a model that ties the rules of the week together. It is asked once, and nobody has to tap for it. */
import { useEffect } from 'react';

import { AskFlow } from '#app/components/model/ask-flow';
import { useKeptFocus } from '#app/components/model/ask-slot';
import { useAsk } from '#app/components/model/use-ask';
import type { AskRun } from '#app/components/model/ask-run';
import type { Lang } from '#app/lib/lang';

/** Lives as long as the tab: a learner who comes back from the exercises finds the same text, and it is not paid twice. */
const texts = new Map<string, AskRun>();
const asked = new WeakSet<AskRun>();

export function WeekText({ week, lang }: { week: number; lang: Lang }) {
  const ask = useAsk({ kind: 'week', lang, week }, texts);
  const root = useKeptFocus(ask);
  const { run } = ask;
  useEffect(() => {
    // A text that was cut off when the learner left has to be asked for again. One that they took off the page stays off.
    if (asked.has(run) && run.read().step !== 'writing') return;
    asked.add(run);
    void run.ask(null);
  }, [run]);
  return (
    <div ref={root} tabIndex={-1} className="outline-none">
      {ask.state.step !== 'closed' && (
        <div className="mt-5">
          <AskFlow ask={ask} />
        </div>
      )}
      {ask.sheet}
    </div>
  );
}
