import { useEffect, useRef } from 'react';
import { ArrowRight, CircleCheck, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { countText } from '../text/count-text';
import { TextButton } from '../ui/text-link';
import type { EndFacts } from './end-session';
import { backPathOf } from './request';
import type { SessionRequest } from './start-session';

const TITLES = { day: 'endTitle', unit: 'endUnitTitle', part: 'endPartTitle', words: 'endWordsTitle' } as const;

export interface EndCardProps {
  facts: EndFacts;
  /** A unit, a part or words that were practised by hand do not declare the day done. */
  practised: keyof typeof TITLES;
  /** The part of Practice where the session was opened. */
  backTo: string;
  onMore: () => void;
}

/** Two facts, and the way out. No points and no praise. */
export function EndCard({ facts, practised, backTo, onMore }: EndCardProps) {
  const { t } = useTranslation('session');
  const { t: tPractice } = useTranslation('practice');
  const headRef = useRef<HTMLHeadingElement>(null);
  const { safeNow, tomorrow, hasMore, hasPage } = facts;
  const back = tomorrow.words + tomorrow.rules;
  const isToPage = hasPage && practised === 'day';

  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
  }, []);

  const sentences = [
    safeNow > 0 ? t('endMoved', { count: safeNow }) : '',
    back > 0 ? t('endTomorrow', { count: back, what: countText(tomorrow, tPractice) }) : '',
  ].filter((text) => text !== '');
  return (
    <div>
      <div className="flex items-start gap-3">
        <CircleCheck aria-hidden="true" className="mt-1 size-7 shrink-0 text-success" />
        <h2
          ref={headRef}
          tabIndex={-1}
          className="min-w-0 font-display text-[1.75rem] leading-tight font-semibold tracking-tight outline-none"
        >
          {t(TITLES[practised])}
        </h2>
      </div>
      {sentences.length > 0 && (
        <div className="mt-4 grid gap-1.5 rounded-xl border bg-surface-subtle p-4 tabular-nums">
          {sentences.map((sentence) => (
            <p key={sentence}>{sentence}</p>
          ))}
        </div>
      )}
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild className="h-11 px-4 max-sm:flex-1">
          <Link to={isToPage ? '/' : backTo}>
            {t(isToPage ? 'toPage' : 'toPractice')}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        {hasMore && (
          <Button type="button" variant="outline" className="h-11 px-4 max-sm:flex-1" onClick={onMore}>
            {t('more')}
          </Button>
        )}
      </div>
    </div>
  );
}

export function NothingHere({ request }: { request: SessionRequest }) {
  const { t } = useTranslation('session');
  return (
    <div>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('nothingTitle')}</h2>
      <p className="mt-2 max-w-[46ch] text-muted-foreground">{t(request.kind === 'topic' ? 'nothingTopicBody' : 'nothingBody')}</p>
      <Button asChild className="mt-5 h-11 px-4">
        <Link to={backPathOf(request)}>{t('toPractice')}</Link>
      </Button>
    </div>
  );
}

export function SessionFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('session');
  return (
    <div role="alert">
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('failedTitle')}</h2>
      <p className="mt-2 max-w-[46ch] text-muted-foreground">{t('failedBody')}</p>
      <TextButton className="mt-3" onClick={onRetry}>
        <RotateCcw aria-hidden="true" />
        {t('retry')}
      </TextButton>
    </div>
  );
}
