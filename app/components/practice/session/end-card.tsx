import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import { TextButton } from '../ui/text-link';
import type { EndFacts } from './end-session';

export interface EndCardProps {
  facts: EndFacts;
  /** One unit was practised by hand, so the day is not declared done. */
  isUnit: boolean;
  onMore: () => void;
}

/** Two facts, and the way out. No points and no praise. */
export function EndCard({ facts, isUnit, onMore }: EndCardProps) {
  const { t } = useTranslation('session');
  const headRef = useRef<HTMLHeadingElement>(null);
  const { safeNow, tomorrow, hasMore } = facts;

  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
  }, []);

  const sentences = [
    safeNow > 0 ? t('endMoved', { count: safeNow }) : '',
    tomorrow > 0 ? t('endTomorrow', { count: tomorrow }) : '',
  ].filter((text) => text !== '');
  return (
    <div>
      <h2
        ref={headRef}
        tabIndex={-1}
        className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight outline-none"
      >
        {t(isUnit ? 'endUnitTitle' : 'endTitle')}
      </h2>
      {sentences.length > 0 && <p className="mt-2 max-w-[60ch]">{sentences.join(' ')}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button asChild className="h-11 px-4">
          <Link to={isUnit ? '/practice' : '/'}>{t(isUnit ? 'toPractice' : 'toPage')}</Link>
        </Button>
        {hasMore && (
          <Button type="button" variant="outline" className="h-11 px-4" onClick={onMore}>
            {t('more')}
          </Button>
        )}
      </div>
    </div>
  );
}

export function NothingHere() {
  const { t } = useTranslation('session');
  return (
    <div>
      <h2 className="font-display text-[1.375rem] font-semibold tracking-tight">{t('nothingTitle')}</h2>
      <p className="mt-2 max-w-[46ch] text-muted-foreground">{t('nothingBody')}</p>
      <Button asChild className="mt-5 h-11 px-4">
        <Link to="/practice">{t('toPractice')}</Link>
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
        {t('retry')}
      </TextButton>
    </div>
  );
}
