/** A talk that has stopped in the middle. The lines stay, and the learner says how it goes on. */
import { useTranslation } from 'react-i18next';

import { AskProblem, type ShownProblem } from '#app/components/model/ask-problem';
import type { ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { Button } from '#app/components/ui/button';
import type { AiProblem } from '#app/lib/ai/model/port';
import { cn } from '#app/lib/utils';

/** Nothing that the learner could put right: the same step is simply tried again. */
const STOPS: ReadonlySet<AiProblem> = new Set(['stopped', 'failed', 'device-failed', 'cut-off', 'unreadable']);

export function shownProblem(problem: AiProblem): ShownProblem {
  if (problem === 'stopped') return 'failed';
  // Its connection was removed while the talk was open. Settings is the way back, as for a key that is gone.
  return problem === 'not-connected' ? 'needs-key' : problem;
}

export interface TalkProblemProps {
  problem: AiProblem;
  who: ModelWho;
  /** false: the model did not even begin, so there is nothing to end and no line to keep. */
  hasLines: boolean;
  onGoOn: () => void;
  onFinish: () => void;
}

export function TalkProblem({ problem, who, hasLines, onGoOn, onFinish }: TalkProblemProps) {
  const { t } = useTranslation(['tutor', 'talk']);
  const finish = <QuietButton onClick={onFinish}>{t('talk:finish')}</QuietButton>;
  if (hasLines && STOPS.has(problem)) {
    return (
      <div className="mt-6 border-t pt-4">
        <output className="block max-w-[60ch] text-sm">{t('tutor:talk.stopped')}</output>
        <div className="mt-3 flex flex-wrap items-center gap-x-5">
          <Button type="button" variant="outline" className="h-11 px-4" onClick={onGoOn}>
            {t('tutor:talk.goOn')}
          </Button>
          {finish}
        </div>
      </div>
    );
  }
  return (
    <div className={cn(hasLines && 'mt-6 border-t pt-4')}>
      <AskProblem problem={shownProblem(problem)} who={who} onAgain={onGoOn} onClose={onFinish} />
      {hasLines && finish}
    </div>
  );
}
