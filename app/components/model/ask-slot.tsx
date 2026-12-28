/** "Ask about this word": the quiet row at the end of a card, and the box that opens in its place. */
import { PencilLine } from 'lucide-react';
import { useEffect, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { TextButton } from '#app/components/practice/ui/text-link';
import { reportError } from '#app/lib/report-error';
import { cn } from '#app/lib/utils';
import { AskFlow } from './ask-flow';
import type { AskAnchor } from './ask-run';
import { NoModelLine } from './ask-waiting';
import { useAsk, type Ask } from './use-ask';
import { useIsOfferDue, useOfferAnswer } from './use-tutor-offer';

const ROWS = {
  word: 'ask.word',
  sentence: 'ask.sentence',
  rule: 'ask.rule',
} as const satisfies Record<AskedAnchor['kind'], string>;

type AskedAnchor = Extract<AskAnchor, { kind: 'word' | 'sentence' | 'rule' }>;

/**
 * The button that a learner pressed goes away with each step. Without this the focus falls to the top of the page,
 * and a keyboard has to walk the whole way again.
 */
export function useKeptFocus(ask: Ask): RefObject<HTMLDivElement | null> {
  const root = useRef<HTMLDivElement>(null);
  const isFirst = useRef(true);
  const { step } = ask.state;
  const isKept = ask.state.step === 'answer' && ask.state.noteId !== null;
  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    if (document.activeElement !== null && document.activeElement !== document.body) return;
    const box = root.current;
    const target = step === 'closed' ? (box?.querySelector('button') ?? box) : box;
    target?.focus({ preventScroll: true });
  }, [step, isKept]);
  return root;
}

export interface AskSlotProps {
  anchor: AskedAnchor;
  /** The line around the closed row and around the open box. */
  rowClassName?: string;
  boxClassName?: string;
}

function AskPlace({ anchor, rowClassName = 'mt-1 border-t pt-1', boxClassName = 'mt-4 border-t border-brand-ink pt-4' }: AskSlotProps) {
  const { t } = useTranslation('tutor');
  const ask = useAsk(anchor);
  const root = useKeptFocus(ask);
  const isClosed = ask.state.step === 'closed';
  const name = t(ROWS[anchor.kind]);
  const open = (): void => {
    ask.run.open().catch((cause: unknown) => reportError(cause, { operation: 'tutor-open' }));
  };
  return (
    <div ref={root} tabIndex={-1} className="outline-none">
      {isClosed ?
        <div className={rowClassName}>
          <TextButton onClick={open}>
            <PencilLine aria-hidden="true" />
            {name}
          </TextButton>
        </div>
      : <section aria-label={name} className={boxClassName}>
          <AskFlow ask={ask} />
        </section>
      }
      {isClosed && anchor.kind === 'sentence' && <UnaskedOffer onSee={ask.openSheet} />}
      {ask.sheet}
    </div>
  );
}

/** After a few sentences without a model, one line says that there could be one. */
function UnaskedOffer({ onSee }: { onSee: () => void }) {
  const isDue = useIsOfferDue();
  const { refuse } = useOfferAnswer();
  return isDue && <NoModelLine onSee={onSee} onRefuse={refuse} />;
}

/** Another word is another question: the old run ends, and nothing of its answer stays. */
export function AskSlot(props: AskSlotProps) {
  return <AskPlace key={JSON.stringify(props.anchor)} {...props} />;
}

export interface AskBoxProps {
  anchor: AskedAnchor;
  /** Counts the taps that asked for the box. Each new number opens it. */
  taps: number;
  className?: string;
}

/**
 * The box alone, for a place where the way in is a menu. It stays on the page after it was closed, because an answer
 * that was taken off can come back.
 */
export function AskBox({ anchor, taps, className }: AskBoxProps) {
  const { t } = useTranslation('tutor');
  const ask = useAsk(anchor);
  const root = useKeptFocus(ask);
  const { run, state } = ask;
  useEffect(() => {
    run.open().catch((cause: unknown) => reportError(cause, { operation: 'tutor-open' }));
  }, [run, taps]);
  const isClosed = state.step === 'closed';
  return (
    <div ref={root} tabIndex={-1} className={cn('outline-none', !isClosed && className)}>
      {!isClosed && (
        <section aria-label={t(ROWS[anchor.kind])}>
          <AskFlow ask={ask} />
        </section>
      )}
      {ask.sheet}
    </div>
  );
}
