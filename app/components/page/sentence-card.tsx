import { useTranslation } from 'react-i18next';

import { AskSlot } from '#app/components/model/ask-slot';
import { SecondAnswerSlot } from '#app/components/model/second-answer-slot';
import { SentenceNotesSlot } from '#app/components/model/sentence-notes-slot';
import { AlsoListed } from '#app/components/page/also-listed';
import { AnswerCard } from '#app/components/page/answer-card';
import { BetterAnswerOffer } from '#app/components/page/better-answer';
import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { PivotLine } from '#app/components/page/pivot-line';
import { RuleLinks } from '#app/components/page/rule-links';
import { OwnSource } from '#app/components/page/source-mark';
import { StandingNote } from '#app/components/page/standing-note';
import { StudyLine } from '#app/components/page/study-line';
import { ForWhom } from '#app/components/page/written-line';
import type { PhraseText } from '#app/lib/dictionary/contracts';
import { nativeName } from '#app/lib/dictionary/languages';
import type { Lang } from '#app/lib/lang';
import type { PageRequest } from '#app/lib/page/request';
import type { BetterAnswer, SentenceAnswer } from '#app/lib/page/translate-run';
import { cn } from '#app/lib/utils';

export interface SentenceCardProps {
  request: PageRequest;
  answer: SentenceAnswer;
  entryId: string;
  /** The side whose words can be tapped. The other side is plain. */
  studied: Lang;
  /** "Tap a word to see what it means", for a reader who has not done it yet. */
  hasTapHint: boolean;
  better: BetterAnswer | null;
  onImprove: () => void;
}

export function SentenceCard({ request, answer, entryId, studied, hasTapHint, better, onImprove }: SentenceCardProps) {
  const { t } = useTranslation('translate');
  const { text, from, to } = request;
  const isTargetStudied = studied === to;
  const lines: readonly PhraseText[] = answer.written ?? [{ text: answer.text }];
  // Two texts for two kinds of people: each has its own label and its own buttons. One text alone gets no label,
  // there is nothing to choose, and "To a friend or a child" is wrong above "Will you marry me?".
  const isPaired = lines.length > 1;
  const studiedText = isTargetStudied ? lines.map((line) => line.text).join(' ') : text;
  const first =
    isTargetStudied ? { text: answer.text, gloss: text, into: from } : { text, gloss: answer.text, into: to };
  const actionsFor = (translation: string) => (
    <>
      <ListenButton text={translation} lang={to} />
      <CopyButton text={translation} />
    </>
  );
  return (
    <AnswerCard label={t('answer')}>
      <div className="-mt-2 -mr-2 mb-1 flex min-h-11 items-center justify-between">
        <span className="text-sm font-medium">{nativeName(to)}</span>
        {!isPaired && <div className="flex">{actionsFor(answer.text)}</div>}
      </div>
      {lines.map(({ text: translation, register }) => (
        <div key={translation} className={cn(isPaired && 'mb-2 border-t pt-1')}>
          {isPaired && register !== undefined && (
            <ForWhom register={register} lang={to} actions={actionsFor(translation)} />
          )}
          {isTargetStudied ?
            <StudyLine text={translation} lang={to} into={from} gloss={text} entryId={entryId} />
          : <p lang={to} className="pt-1.5 pb-2 text-xl font-medium whitespace-pre-line wrap-anywhere">
              {translation}
            </p>
          }
        </div>
      ))}
      {!isTargetStudied && (
        <StudyLine key={text} text={text} lang={from} into={to} gloss={answer.text} entryId={entryId} size="small" />
      )}
      {hasTapHint && <p className="pt-1 text-sm text-muted-foreground">{t('tapHint')}</p>}
      {answer.written !== null && (
        <>
          <OwnSource isPhrase className="mt-3" />
          <AlsoListed request={request} entryId={entryId} studied={studied} />
        </>
      )}
      <PivotLine answer={answer} to={to} />
      {better !== null && <BetterAnswerOffer direction={{ from, to }} better={better} onImprove={onImprove} />}
      {/* A sentence of the phrasebook needs no second opinion. */}
      {answer.written === null && <SecondAnswerSlot text={text} from={from} to={to} first={answer.text} />}
      <SentenceNotesSlot
        sentence={first.text}
        lang={studied}
        translation={first.gloss}
        translationLang={first.into}
        entryId={entryId}
      />
      <RuleLinks text={studiedText} lang={studied} />
      <StandingNote entryId={entryId} />
      <AskSlot
        anchor={{
          kind: 'sentence',
          lang: studied,
          text: first.text,
          translation: first.gloss,
          translationLang: first.into,
          entryId,
        }}
      />
    </AnswerCard>
  );
}
