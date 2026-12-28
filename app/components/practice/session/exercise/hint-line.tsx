import { Lightbulb } from 'lucide-react';

import type { Lang } from '#app/lib/lang';
import { ExplainText } from '../../text/explain-text';

/** The help that the learner asked for, with the sign of the button that brought it. */
export function HintLine({ text, lang }: { text: string; lang: Lang }) {
  return (
    <p className="mt-3 flex items-start gap-2 text-sm">
      <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0">
        <ExplainText text={text} lang={lang} />
      </span>
    </p>
  );
}
