import type { ReactNode } from 'react';
import { Check, Lightbulb } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';

/** The buttons of a line. They stand under it and never stick to the screen: there they would lie over the letter keys. */
export function ActionRow({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('mt-5 flex flex-wrap gap-2', className)}>{children}</div>;
}

/** The one filled button of a line. It takes the free width on a phone. The margin keeps it out from under the bar. */
export const MAIN_ACTION = 'h-11 scroll-mt-20 flex-[1_1_7rem] sm:min-w-36 sm:flex-none';

export interface AnswerActionsProps {
  canCheck: boolean;
  isHinted: boolean;
  onHint: () => void;
  onReveal: () => void;
}

/** Check, Hint and "Show me". Check is the submit button of the form around it. */
export function AnswerActions({ canCheck, isHinted, onHint, onReveal }: AnswerActionsProps) {
  const { t } = useTranslation('session');
  return (
    <ActionRow>
      <Button type="submit" disabled={!canCheck} className={MAIN_ACTION}>
        <Check aria-hidden="true" />
        {t('check')}
      </Button>
      <Button type="button" variant="outline" disabled={isHinted} onClick={onHint} className="h-11">
        <Lightbulb aria-hidden="true" />
        {t('hint')}
      </Button>
      <Button type="button" variant="ghost" onClick={onReveal} className="h-11 max-sm:w-full">
        {t('show')}
      </Button>
    </ActionRow>
  );
}
