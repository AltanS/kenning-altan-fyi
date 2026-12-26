import { useTranslation } from 'react-i18next';

import { ModelOfferSlot } from '#app/components/model/model-offer-slot';
import { SecondAnswerSlot } from '#app/components/model/second-answer-slot';
import { SentenceNotesSlot } from '#app/components/model/sentence-notes-slot';
import { AnswerCard } from '#app/components/page/answer-card';
import { BetterAnswerOffer } from '#app/components/page/better-answer';
import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { PivotLine } from '#app/components/page/pivot-line';
import { RuleLinks } from '#app/components/page/rule-links';
import { StudyLine } from '#app/components/page/study-line';
import { nativeName } from '#app/lib/dictionary/languages';
import type { Lang } from '#app/lib/lang';
import type { PageRequest } from '#app/lib/page/request';
import type { BetterAnswer, SentenceAnswer } from '#app/lib/page/translate-run';

export interface SentenceCardProps {
  request: PageRequest;
  answer: SentenceAnswer;
  entryId: string;
  /** The side whose words can be tapped. The other side is plain. */
  studied: Lang;
  better: BetterAnswer | null;
  onImprove: () => void;
}

export function SentenceCard({ request, answer, entryId, studied, better, onImprove }: SentenceCardProps) {
  const { t } = useTranslation('translate');
  const { text, from, to } = request;
  const isTargetStudied = studied === to;
  const line =
    isTargetStudied ? { text: answer.text, gloss: text, into: from } : { text, gloss: answer.text, into: to };
  return (
    <AnswerCard label={t('answer')}>
      <div className="-mt-2 -mr-2 mb-1 flex items-center justify-between">
        <span className="text-sm font-medium">{nativeName(to)}</span>
        <div className="flex">
          <ListenButton text={answer.text} lang={to} />
          <CopyButton text={answer.text} />
        </div>
      </div>
      {!isTargetStudied && (
        <p lang={to} className="pt-1.5 pb-2 text-xl font-medium wrap-anywhere">
          {answer.text}
        </p>
      )}
      <StudyLine
        key={line.text}
        text={line.text}
        lang={studied}
        into={line.into}
        gloss={line.gloss}
        entryId={entryId}
        size={isTargetStudied ? 'large' : 'small'}
      />
      <PivotLine answer={answer} to={to} />
      {better !== null && <BetterAnswerOffer direction={{ from, to }} better={better} onImprove={onImprove} />}
      <SecondAnswerSlot text={text} from={from} to={to} first={answer.text} />
      <SentenceNotesSlot
        sentence={line.text}
        lang={studied}
        translation={line.gloss}
        translationLang={line.into}
        entryId={entryId}
      />
      <RuleLinks text={line.text} lang={studied} />
      <ModelOfferSlot />
    </AnswerCard>
  );
}
