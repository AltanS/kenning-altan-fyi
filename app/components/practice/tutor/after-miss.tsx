/**
 * What the tutor can do about one answer. After a miss: the same rule in other words, and, when the miss has no name,
 * a second look at the learner's own answer. The rule and both forms stand above it already, so a learner without a
 * model misses nothing here and finds no button that leads nowhere.
 */
import { useEffect, useEffectEvent, type ReactNode } from 'react';
import { PencilLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { AskFlow } from '#app/components/model/ask-flow';
import { useKeptFocus } from '#app/components/model/ask-slot';
import { HINT_BOX } from '#app/components/model/hint-box';
import { PlaceLine, type ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { useAsk, type Ask } from '#app/components/model/use-ask';
import { Button } from '#app/components/ui/button';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { TextButton } from '../ui/text-link';
import { RuleSources } from './rule-sources';
import { SecondLookBox } from './second-look';
import { useSecondLook, type MissAnchor, type SecondLook } from './use-second-look';

/** Without a model any more, the sheet opens that leads to one. */
function useLookWithSheet(anchor: MissAnchor, ask: Ask): SecondLook {
  const second = useSecondLook(anchor);
  const hasNoModel = second.look.step === 'no-model';
  const leave = useEffectEvent(() => {
    ask.openSheet();
    second.close();
  });
  useEffect(() => {
    if (hasNoModel) leave();
  }, [hasNoModel]);
  return second;
}

export interface AfterMissProps {
  /** One answer for the life of the component: give it a key. */
  anchor: MissAnchor;
  who: ModelWho;
  /** For the way to the rule cards that the model was told about. */
  content: LanguageContent;
  setup: LearnerSetup;
  /** Our rule has no name for this miss, so the answer may be a good one that we did not think of. */
  canLook: boolean;
  /** Takes the exercise out of practice, or out of the course of the learner. */
  onTakeOut: () => void;
  /** The button that does the same in small. */
  hide: ReactNode;
  /** What stands beside it in a course that somebody else has shared. */
  children?: ReactNode;
}

export function AfterMiss(props: AfterMissProps) {
  const { anchor, who, content, setup, canLook, onTakeOut, hide, children } = props;
  const { t } = useTranslation('tutor');
  const ask = useAsk(anchor);
  const root = useKeptFocus(ask);
  const second = useLookWithSheet(anchor, ask);
  const { look } = second;
  const isTold = ask.state.step !== 'closed';
  const isLooking = look.step !== 'closed';
  const couldBeRight = look.step === 'answer' && look.couldBeRight;
  const explain = (): void => void ask.run.ask(null);

  useEffect(() => {
    // The button that was pressed is gone, and a keyboard would fall to the top of the page.
    if (isLooking && document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [isLooking, root]);

  return (
    <div ref={root} tabIndex={-1} className="outline-none">
      <SecondLookBox
        second={second}
        who={who}
        lang={anchor.lang}
        ifYes={<p className="mt-1.5 max-w-[60ch]">{t('miss.yesCounts')}</p>}
      />
      {look.step === 'answer' && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1">
          {couldBeRight && (
            <Button type="button" variant="outline" className="h-11 px-4" onClick={onTakeOut}>
              {t('miss.takeOut')}
            </Button>
          )}
          {!isTold && <QuietButton onClick={explain}>{t('miss.explain')}</QuietButton>}
          <QuietButton onClick={second.drop}>{t('ask.notRight')}</QuietButton>
        </div>
      )}
      {isTold && (
        <section aria-label={t('miss.explain')} className={cn('mt-4', HINT_BOX)}>
          <AskFlow ask={ask} />
          {ask.state.step === 'answer' && <RuleSources unitIds={ask.state.unitIds} content={content} setup={setup} />}
        </section>
      )}
      <div className="flex flex-wrap items-center gap-x-6 empty:hidden">
        {canLook && !isLooking && (
          <TextButton onClick={second.ask}>
            <PencilLine aria-hidden="true" />
            {t('miss.maybe')}
          </TextButton>
        )}
        {!isTold && look.step !== 'answer' && (
          <TextButton onClick={explain}>
            {!canLook && <PencilLine aria-hidden="true" />}
            {t('miss.explain')}
          </TextButton>
        )}
        {!couldBeRight && hide}
        {children}
      </div>
      {!isTold && !isLooking && (
        <div className="mt-1">
          <PlaceLine who={who} />
        </div>
      )}
      {ask.sheet}
    </div>
  );
}

export interface UncheckedLookProps {
  /** One answer for the life of the component: give it a key. */
  anchor: MissAnchor;
  who: ModelWho;
}

/** Beside an answer that nobody has checked. The learner decides, with or without the opinion of a model. */
export function UncheckedLook({ anchor, who }: UncheckedLookProps) {
  const { t } = useTranslation('tutor');
  const ask = useAsk(anchor);
  const root = useKeptFocus(ask);
  const second = useLookWithSheet(anchor, ask);
  const isLooking = second.look.step !== 'closed';
  useEffect(() => {
    if (isLooking && document.activeElement === document.body) root.current?.focus({ preventScroll: true });
  }, [isLooking, root]);
  const judge = <p className="mt-1.5 text-sm text-muted-foreground">{t('miss.judge')}</p>;
  return (
    <div ref={root} tabIndex={-1} className="outline-none">
      {!isLooking && (
        <div className="mt-2">
          <TextButton onClick={second.ask}>
            <PencilLine aria-hidden="true" />
            {t('miss.maybe')}
          </TextButton>
          <PlaceLine who={who} />
        </div>
      )}
      <SecondLookBox
        second={second}
        who={who}
        lang={anchor.lang}
        ifYes={judge}
        ifNo={judge}
      />
      {ask.sheet}
    </div>
  );
}
