import { Lightbulb } from 'lucide-react';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { ExplainText } from '../../text/explain-text';
import { TONE_BOX } from '../../ui/tones';

/** The help that the learner asked for, with the sign of the button that brought it. */
export function HintLine({ text, lang }: { text: string; lang: Lang }) {
  return (
    <p className={cn('mt-4 flex items-start gap-2.5 rounded-xl p-3.5 text-[0.9375rem]', TONE_BOX.hint)}>
      <Lightbulb aria-hidden="true" className="mt-0.5 size-4.5 shrink-0 text-hint" />
      <span className="min-w-0">
        <ExplainText text={text} lang={lang} />
      </span>
    </p>
  );
}
