/** The plan is being made. */
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { BUTTON } from './buttons';
import { Dots } from './dots';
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
      <output className="mt-6 block">
        <p className="flex items-center gap-3 text-sm text-muted-foreground">
          <Dots />
          {t(isFree ? 'planningSlow' : 'planning')}
        </p>
        <div aria-hidden="true" className="mt-2 motion-safe:animate-pulse">
          {BARS.map((width) => (
            <div key={width} className="flex h-11 items-end border-b pb-3">
              <div className={`h-3 rounded-sm bg-accent ${width}`} />
            </div>
          ))}
        </div>
      </output>
      <div className="mt-5">
        <Button type="button" variant="outline" className={BUTTON} onClick={onCancel}>
          {t('cancel')}
        </Button>
      </div>
    </>
  );
}
