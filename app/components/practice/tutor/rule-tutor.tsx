/** Under a rule card: a question about the rule, and a course on it. */
import { PencilLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { AskFlow } from '#app/components/model/ask-flow';
import { useKeptFocus } from '#app/components/model/ask-slot';
import { HINT_BOX } from '#app/components/model/hint-box';
import { useAsk } from '#app/components/model/use-ask';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { TextButton } from '../ui/text-link';
import { useMakeCourse } from './use-make-course';

export interface RuleTutorProps {
  /** One rule for the life of the component: give it a key. */
  unitId: string;
  lang: Lang;
}

export function RuleTutor({ unitId, lang }: RuleTutorProps) {
  const { t } = useTranslation('tutor');
  const anchor = { kind: 'rule', lang, unitId } as const;
  const ask = useAsk(anchor);
  const root = useKeptFocus(ask);
  const makeCourse = useMakeCourse();
  const make = <TextButton onClick={() => makeCourse(anchor)}>{t('practice.makeCourse')}</TextButton>;
  const open = (): void => {
    ask.run.open().catch((cause: Error) => reportError(cause, { operation: 'tutor-open' }));
  };
  return (
    <div ref={root} tabIndex={-1} className="mt-6 outline-none">
      {ask.state.step === 'closed' ?
        <div className="flex flex-wrap items-center gap-x-6 rounded-2xl border bg-card px-5 py-1 shadow-sm">
          <TextButton onClick={open}>
            <PencilLine aria-hidden="true" />
            {t('ask.rule')}
          </TextButton>
          {make}
        </div>
      : <>
          <section aria-label={t('ask.rule')} className={HINT_BOX}>
            <AskFlow ask={ask} />
          </section>
          <div className="mt-2">{make}</div>
        </>
      }
      {ask.sheet}
    </div>
  );
}
