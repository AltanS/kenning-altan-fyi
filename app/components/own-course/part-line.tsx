/** One part of a run, as a card in its panel: what is under way, what the check found, and what can be done when it failed. */
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, CircleCheck, CircleX, ShieldCheck } from 'lucide-react';

import { TextButton } from '#app/components/practice/ui/text-link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import type { Lang } from '#app/lib/lang';
import { modelName } from '#app/lib/own-course/model-names';
import type { PartState } from '#app/lib/own-course/part-line-of';
import type { MakerModels, PartChange } from '#app/lib/own-course/run';
import type { PartView } from '#app/lib/own-course/worker/protocol';
import { cn } from '#app/lib/utils';
import { Dots } from './dots';
import { BOX, INK, type Tone } from './tones';

const STATE_TEXT = { writing: 'stateWriting', checking: 'stateChecking', ready: 'stateReady', notYet: 'stateNotYet', failed: 'stateFailed' } as const;

const TONE_OF = {
  writing: 'target',
  checking: 'target',
  ready: 'success',
  notYet: 'neutral',
  failed: 'miss',
} as const satisfies Record<PartState, Tone>;

function StateMark({ state }: { state: PartState }) {
  const { t } = useTranslation('own');
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap', INK[TONE_OF[state]], state !== 'notYet' && 'font-semibold')}>
      {(state === 'writing' || state === 'checking') && <Dots />}
      {state === 'ready' && <CircleCheck aria-hidden="true" className="size-4" />}
      {state === 'failed' && <CircleX aria-hidden="true" className="size-4" />}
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

/** What the second model has found, or is looking at. */
function CheckerNote({ children }: { children: ReactNode }) {
  return (
    <p className={cn('flex gap-2 rounded-lg px-3 py-2 text-sm tabular-nums', BOX.hint)}>
      <ShieldCheck aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', INK.hint)} />
      <span className="max-w-[60ch] min-w-0 break-words">{children}</span>
    </p>
  );
}

export function PartLine({ n, part, state, models, lang, children }: PartLineProps) {
  const line = useStepLine(part, state, models);
  return (
    <li className={cn('flex gap-3 rounded-xl p-4', BOX[TONE_OF[state]])}>
      <span
        aria-hidden="true"
        className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg border bg-card text-sm font-semibold tabular-nums', state === 'notYet' && 'text-muted-foreground')}
      >
        {n}
      </span>
      <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-2.5 pt-1">
        {/* On a phone the state stands under the title, so a long title keeps its line. */}
        <div className="flex min-w-0 flex-col gap-x-4 gap-y-1 sm:flex-row sm:items-baseline sm:justify-between">
          <span className={cn('min-w-0 font-semibold break-words', state === 'notYet' && 'text-muted-foreground')}>{part.title}</span>
          <StateMark state={state} />
        </div>
        {line !== null && state === 'failed' && <p className="max-w-[60ch] text-sm">{line}</p>}
        {line !== null && state !== 'failed' && <CheckerNote>{line}</CheckerNote>}
        {state === 'ready' && part.changes.length > 0 && <Changes changes={part.changes} lang={lang} />}
        {state === 'failed' && children !== undefined && <div className="flex flex-wrap items-center gap-x-4 gap-y-1">{children}</div>}
      </div>
    </li>
  );
}
