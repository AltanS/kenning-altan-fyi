import { useRef, type ReactNode } from 'react';
import { BookOpen, PenLine, Play, Plus, RotateCcw, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import type { PlanPart } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { rulePath } from '../own/paths';
import { Fill } from '../text/fill';
import { Target } from '../text/target-text';
import { PANEL } from '../ui/panel';
import type { PlanLineText } from './plan-lines';

const TITLE = 'font-display text-lg leading-snug font-semibold tracking-tight';
const TEXT_LINK = 'inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline';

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
        <Play aria-hidden="true" />
        <span className="min-w-0">{t('offer', { title })}</span>
      </Button>
    </div>
  );
}

const PART_ICONS = { 'bring-back': RotateCcw, new: Plus, make: PenLine } as const satisfies Record<
  PlanPart,
  LucideIcon
>;

function LineText({ line, lang, children }: { line: PlanLineText; lang: Lang; children?: ReactNode }) {
  const { t } = useTranslation('practice');
  const Icon = PART_ICONS[line.part];
  return (
    <li className="flex items-start gap-3.5 rounded-xl border bg-surface-subtle p-4">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-target-border bg-target-subtle text-target">
        <Icon aria-hidden="true" className="size-4.5" />
      </span>
      <div className="min-w-0 flex-1">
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
          <Link to={rulePath(line.newUnit.id)} className={cn(TEXT_LINK, '-mb-2 gap-1.5')}>
            <BookOpen aria-hidden="true" className="size-4 text-hint" />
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

/** What today holds, in three lines at most. The course offer stands in the part "new". */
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
      <section className={cn(PANEL, 'sm:p-5')}>
        <h2 className={TITLE}>{t('part.new')}</h2>
        {offerButton}
      </section>
    );
  }
  return (
    <section className={cn(PANEL, 'sm:p-5')}>
      <h2 ref={headRef} tabIndex={-1} className={cn(TITLE, 'mb-3 outline-none')}>
        {t('planHeading')}
      </h2>
      <ol className="grid gap-2.5">
        {shown.map((line) => (
          <LineText key={line.part} line={line} lang={lang}>
            {line.part === 'new' && offerButton}
          </LineText>
        ))}
      </ol>
      <p className="mt-3 text-sm text-muted-foreground">{t('comesOnce')}</p>
    </section>
  );
}

export { TEXT_LINK };
