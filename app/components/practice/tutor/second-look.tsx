/** What a model says to "Could mine be right too?" It is a note for the learner and changes no verdict. */
import type { ReactNode } from 'react';
import { Equal, EqualNot } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { AskNotice, AskProblem } from '#app/components/model/ask-problem';
import { HINT_BOX } from '#app/components/model/hint-box';
import { StillWriting, TutorText } from '#app/components/model/model-answer';
import { ModelLine, type ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { useTutorServices } from '#app/components/model/tutor-services';
import type { ModelMark } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import type { SecondLook } from './use-second-look';

interface LookAnswerProps {
  couldBeRight: boolean;
  note: string;
  mark: ModelMark;
  lang: Lang;
  /** What stands between the note and the mark: whose word counts here. */
  children: ReactNode;
}

function LookAnswer({ couldBeRight, note, mark, lang, children }: LookAnswerProps) {
  const { t } = useTranslation('tutor');
  const { tutor } = useTutorServices();
  const Sign = couldBeRight ? Equal : EqualNot;
  const { family, cls } = mark;
  return (
    <>
      <p className="flex max-w-[60ch] items-start gap-2 font-semibold">
        <Sign aria-hidden="true" className="mt-1 size-4 shrink-0" />
        <span className="min-w-0">{t(couldBeRight ? 'miss.yes' : 'miss.no')}</span>
      </p>
      <div className="mt-1.5">
        <TutorText sentences={[note]} lang={lang} />
      </div>
      {children}
      <ModelLine who={mark} info={tutor.infoOf({ family, cls, move: 'second-look', lang })} />
    </>
  );
}

export interface SecondLookBoxProps {
  second: SecondLook;
  who: ModelWho;
  lang: Lang;
  /** Whose word counts, when the model thinks that the answer could be right, and when it does not. */
  ifYes: ReactNode;
  ifNo?: ReactNode;
}

export function SecondLookBox({ second, who, lang, ifYes, ifNo }: SecondLookBoxProps) {
  const { t } = useTranslation('tutor');
  const { look, ask, close } = second;
  if (look.step === 'closed' || look.step === 'no-model') return null;
  return (
    <section aria-label={t('miss.maybe')} aria-live="polite" className={cn('mt-4', HINT_BOX)}>
      {look.step === 'reading' && (
        <p>
          <StillWriting>{t('miss.reading')}</StillWriting>
        </p>
      )}
      {look.step === 'answer' && (
        <LookAnswer {...look} lang={lang}>
          {look.couldBeRight ? ifYes : ifNo}
        </LookAnswer>
      )}
      {look.step === 'refused' && (
        <AskNotice text={t('problem.refused')}>
          <QuietButton onClick={close}>{t('ask.close')}</QuietButton>
        </AskNotice>
      )}
      {look.step === 'problem' && <AskProblem problem={look.problem} who={who} onAgain={ask} onClose={close} />}
    </section>
  );
}
