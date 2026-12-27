import { useState } from 'react';
import { ScrollText } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '#app/components/ui/sheet';
import type { Lang } from '#app/lib/lang';
import type { Unit } from '#app/lib/tutor/types';
import { cn } from '#app/lib/utils';
import { RuleBody } from '../course/rule-body';
import type { LearnerSetup } from '../learner/learner-setup';
import { titleFace } from '../own/title-face';
import { TextButton } from '../ui/text-link';

export interface RuleLinkProps {
  unit: Unit;
  lang: Lang;
  setup: LearnerSetup;
  /** What the button says. Without it: "The rule: ...". */
  label?: (title: string) => string;
}

/** Opens in place: leaving the page here would lose the exercise that waits at the end. */
export function RuleLink({ unit, lang, setup, label }: RuleLinkProps) {
  const { t } = useTranslation('session');
  const [isOpen, setIsOpen] = useState(false);
  const title = unit.title[setup.explainIn];
  return (
    <>
      <TextButton onClick={() => setIsOpen(true)}>
        <ScrollText aria-hidden="true" />
        {label === undefined ? t('ruleLink', { title }) : label(title)}
      </TextButton>
      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-lg">
          <SheetHeader className="pr-12">
            <SheetTitle className={cn('text-xl', titleFace(unit.id))}>{title}</SheetTitle>
            <SheetDescription className="sr-only">{unit.goal[setup.explainIn]}</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-6">
            <RuleBody unit={unit} lang={lang} setup={setup} />
            <Button type="button" variant="outline" className="mt-6 h-11 w-full" onClick={() => setIsOpen(false)}>
              {t('closeRule')}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
