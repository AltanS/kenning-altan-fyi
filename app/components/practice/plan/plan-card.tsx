import { useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { rulePath } from '../own/paths';
import { Fill } from '../text/fill';
import { Target } from '../text/target-text';
import type { PlanLineText } from './plan-lines';

const TEXT_LINK = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline';

export interface PlanHeadProps {
  /** The one large line: "5 words and 1 rule", or "Done for today." */
  title: string;
  /** Under it: how long it takes, or what comes next. */
  children: ReactNode;
  /** The one button of the page. */
  action: ReactNode;
}

/** The top of the page, closed by an ink rule: how much waits, and one button. */
export function PlanHead({ title, children, action }: PlanHeadProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-4">
      <div className="min-w-0">
        <p className="text-[2.5rem] leading-[1.1] font-semibold tracking-[-0.03em] text-balance">{title}</p>
        <div className="mt-1 text-muted-foreground">{children}</div>
      </div>
      {action}
    </div>
  );
}

function OfferButton({ title, onStart }: { title: string; onStart: () => void }) {
  const { t } = useTranslation('practice');
  return (
    <div className="mt-2">
      <p className="text-sm text-muted-foreground">{t('offerLine')}</p>
      <Button
        type="button"
        variant="outline"
        className="mt-2 h-auto min-h-11 px-4 py-2 text-left whitespace-normal"
        onClick={onStart}
      >
        {t('offer', { title })}
      </Button>
    </div>
  );
}

function LineText({ line, n, lang, children }: { line: PlanLineText; n: number; lang: Lang; children?: ReactNode }) {
  const { t } = useTranslation('practice');
  return (
    <li className="grid grid-cols-[1.5rem_1fr] border-b py-3.5">
      <span aria-hidden="true" className="text-sm leading-6 font-medium text-muted-foreground tabular-nums">
        {n}
      </span>
      <div className="min-w-0">
        <p className="font-semibold">{line.title}</p>
        {line.details.map((detail) => (
          <p key={detail}>{detail}</p>
        ))}
        {line.named !== null && (
          <p>
            <Fill text={line.named.text}>
              <Target lang={lang}>{line.named.names}</Target>
            </Fill>
          </p>
        )}
        {line.why.length > 0 && <p className="mt-0.5 text-sm text-muted-foreground">{line.why.join(' ')}</p>}
        {line.newUnit !== null && (
          <Link to={rulePath(line.newUnit.id)} className={TEXT_LINK}>
            {t('readRule')}
          </Link>
        )}
        {children}
      </div>
    </li>
  );
}

export interface PlanCardProps {
  lines: readonly PlanLineText[];
  /** The learned language. */
  lang: Lang;
  /** The unit the course would start with. null when the learner is in the course, or there is none. */
  offer: { title: string; onStart: () => Promise<void> } | null;
}

/** What today holds, in three numbered lines at most. The course offer stands in the part "new". */
export function PlanCard({ lines, lang, offer }: PlanCardProps) {
  const { t } = useTranslation('practice');
  const headRef = useRef<HTMLHeadingElement>(null);
  const hasNew = lines.some((line) => line.part === 'new');

  // The offer is gone after the tap, so the focus goes to the plan that has just changed.
  const start = (): void => {
    if (offer === null) return;
    void offer.onStart().then(() => headRef.current?.focus());
  };
  const offerButton = offer === null ? null : <OfferButton title={offer.title} onStart={start} />;
  const shown: PlanLineText[] =
    hasNew || offer === null ?
      [...lines]
    : lines.toSpliced(lines.filter((line) => line.part === 'bring-back').length, 0, {
        part: 'new',
        title: t('part.new'),
        details: [],
        named: null,
        why: [],
        newUnit: null,
      });

  // Nothing is planned, so there is no plan to draw: the offer stands alone.
  if (lines.length === 0) {
    return (
      <section>
        <h2 className="text-sm font-semibold">{t('part.new')}</h2>
        {offerButton}
      </section>
    );
  }
  return (
    <section>
      <h2 ref={headRef} tabIndex={-1} className="mb-2 text-sm font-semibold outline-none">
        {t('planHeading')}
      </h2>
      <ol className="border-t">
        {shown.map((line, index) => (
          <LineText key={line.part} line={line} lang={lang} n={index + 1}>
            {line.part === 'new' && offerButton}
          </LineText>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted-foreground">{t('comesOnce')}</p>
    </section>
  );
}

export { TEXT_LINK };
