/** One part of a run, as a row of its panel: what is under way, what the check found, and what can be done when it failed. */
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';

import { TextButton } from '#app/components/practice/ui/text-link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { Lang } from '#app/lib/lang';
import { modelName } from '#app/lib/own-course/model-names';
import type { PartState } from '#app/lib/own-course/part-line-of';
import type { MakerModels, PartChange } from '#app/lib/own-course/run';
import type { PartView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { Dots } from './dots';

const STATE_TEXT = { writing: 'stateWriting', checking: 'stateChecking', ready: 'stateReady', notYet: 'stateNotYet', failed: 'stateFailed' } as const;

function StateMark({ state }: { state: PartState }) {
  const { t } = useTranslation('own');
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap', state === 'notYet' ? 'text-muted-foreground' : 'font-medium')}>
      {(state === 'writing' || state === 'checking') && <Dots />}
      {state === 'ready' && <Check aria-hidden="true" className="size-4 text-success" />}
      {state === 'failed' && <TriangleAlert aria-hidden="true" className="size-4 text-warning" />}
      {/* Only this speaks, and only when the state changes. */}
      <span aria-live="polite">{t(STATE_TEXT[state])}</span>
    </span>
  );
}

/** What the ruling is about. Every exercise can be solved, and a form in it or on the card is doubted all the same. */
function useRulingLine(part: PartView, writer: string): string {
  const { t } = useTranslation('own');
  const count = part.written - part.solved - part.leftOut;
  return count > 0 ? t('stepRuling', { count, model: writer }) : t('stepRulingForms', { model: writer });
}

function useStepLine(part: PartView, state: PartState, models: MakerModels): string | null {
  const { t } = useTranslation('own');
  const checker = modelName(models.fast.model);
  const ruling = useRulingLine(part, modelName(models.advanced.model));
  if (state === 'failed') return t('stepFailed');
  if (state === 'checking') {
    return part.step === 'ruling'
      ? ruling
      : t('stepSolving', { count: part.written, model: checker });
  }
  if (state !== 'ready') return null;
  const count = part.written - part.leftOut;
  return [
    part.solved >= count ? t('stepSolvedAll', { count, model: checker }) : t('stepSolvedSome', { count, solved: part.solved, model: checker }),
    part.changed > 0 ? t('stepChanged', { changed: part.changed }) : null,
    part.leftOut > 0 ? t('stepDropped', { dropped: part.leftOut }) : null,
    part.isUnfinished ? t('stepUnfinished') : null,
  ]
    .filter((line) => line !== null)
    .join(' ');
}

function Changes({ changes, lang }: { changes: readonly PartChange[]; lang: Lang }) {
  const { t } = useTranslation('own');
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  const Chevron = isOpen ? ChevronUp : ChevronDown;
  return (
    <div>
      <TextButton aria-expanded={isOpen} aria-controls={listId} onClick={() => setIsOpen(!isOpen)}>
        <Chevron aria-hidden="true" />
        {t('whatChanged')}
      </TextButton>
      <ul id={listId} hidden={!isOpen} className="grid gap-2 pb-1">
        {changes.map((change) => (
          <li key={`${change.key} ${change.given} ${change.reason}`} className="text-sm">
            {change.given !== null && (
              <span>{change.isText ? t('changedText', { was: change.key, now: change.given }) : t('changedLine', { given: change.given, key: change.key })} </span>
            )}
            <span className="text-muted-foreground">
              <ExplainText text={change.reason ?? ''} lang={lang} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface PartLineProps {
  n: number;
  part: PartView;
  state: PartState;
  models: MakerModels;
  lang: Lang;
  /** The buttons of a failed part. */
  children?: ReactNode;
}

export function PartLine({ n, part, state, models, lang, children }: PartLineProps) {
  const line = useStepLine(part, state, models);
  return (
    <li className="grid grid-cols-[1.25rem_1fr] items-baseline gap-x-3 px-4 py-3.5">
      <span aria-hidden="true" className="text-sm text-muted-foreground tabular-nums">
        {n}
      </span>
      {/* On a phone the state stands under the title, so a long title keeps its line. */}
      <div className="flex min-w-0 flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-baseline sm:justify-between">
        <span className={cn('min-w-0 font-semibold break-words', state === 'notYet' && 'text-muted-foreground')}>{part.title}</span>
        <StateMark state={state} />
      </div>
      {line !== null && <p className="col-start-2 mt-1 max-w-[60ch] text-sm text-muted-foreground tabular-nums">{line}</p>}
      {state === 'ready' && part.changes.length > 0 && (
        <div className="col-start-2">
          <Changes changes={part.changes} lang={lang} />
        </div>
      )}
      {state === 'failed' && children !== undefined && <div className="col-start-2 mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">{children}</div>}
    </li>
  );
}
