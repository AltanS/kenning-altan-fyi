import type { ReactNode } from 'react';
import { Lightbulb } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';

/** The buttons of a line. They stay at the bottom edge when the line is longer than the screen. */
export function ActionRow({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 mt-5 flex flex-wrap gap-2 bg-background pt-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)]">
      {children}
    </div>
  );
}

/** The one filled button of a line. It takes the free width on a phone. */
export const MAIN_ACTION = 'h-11 flex-[1_1_9rem] sm:min-w-36 sm:flex-none';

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
        {t('check')}
      </Button>
      <Button type="button" variant="outline" disabled={isHinted} onClick={onHint} className="h-11">
        <Lightbulb aria-hidden="true" />
        {t('hint')}
      </Button>
      <Button type="button" variant="ghost" onClick={onReveal} className="h-11">
        {t('show')}
      </Button>
    </ActionRow>
  );
}
