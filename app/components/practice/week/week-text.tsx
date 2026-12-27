/** One short text of a model that ties the rules of the week together. It is asked once, and nobody has to tap for it. */
import { useEffect } from 'react';

import { AskFlow } from '#app/components/model/ask-flow';
import { useKeptFocus } from '#app/components/model/ask-slot';
import { useAsk } from '#app/components/model/use-ask';
import type { Lang } from '#app/lib/lang';

export function WeekText({ week, lang }: { week: number; lang: Lang }) {
  const ask = useAsk({ kind: 'week', lang, week });
  const root = useKeptFocus(ask);
  const { run } = ask;
  useEffect(() => {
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
