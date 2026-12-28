/** The plan is being made. */
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';
import { BUTTON } from './buttons';
import { Dots } from './dots';
import { PANEL } from './panel';
import { WishLine } from './wish-line';

const BARS = ['w-3/5', 'w-2/5', 'w-1/2'];

export interface PlanningViewProps {
  request: string;
  /** Such a model runs at home, and nobody knows how long it takes. */
  isFree: boolean;
  onCancel: () => void;
}

export function PlanningView({ request, isFree, onCancel }: PlanningViewProps) {
  const { t } = useTranslation('own');
  return (
    <>
      <WishLine text={request} />
      <output className={cn('mt-6 block', PANEL)}>
        <p className="flex items-center gap-3 border-b px-4 py-3 text-sm">
          <Dots />
          <span className="min-w-0">{t(isFree ? 'planningSlow' : 'planning')}</span>
        </p>
        <div aria-hidden="true" className="divide-y motion-safe:animate-pulse">
          {BARS.map((width) => (
            <div key={width} className="flex h-12 items-center gap-3 px-4">
              <div className="size-3 rounded-sm bg-accent" />
              <div className={cn('h-3 rounded-sm bg-accent', width)} />
            </div>
          ))}
        </div>
      </output>
      <div className="mt-4">
        <Button type="button" variant="outline" className={BUTTON} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </>
  );
}
