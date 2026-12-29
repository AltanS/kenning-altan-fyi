import { useTranslation } from 'react-i18next';

import { AskSlot } from '#app/components/model/ask-slot';
import { CapableDeskActions } from '#app/components/model/capable-desk';
import { SentenceHelp } from '#app/components/model/sentence-help';
import { AlsoListed } from '#app/components/page/also-listed';
import { AnswerCard, MoreCard } from '#app/components/page/answer-card';
import { BetterAnswerOffer } from '#app/components/page/better-answer';
import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { WithNoteSlot } from '#app/components/page/note-slot';
import { PivotLine } from '#app/components/page/pivot-line';
import { RuleLinks } from '#app/components/page/rule-links';
import { OwnSource } from '#app/components/page/source-mark';
import { StandingNote } from '#app/components/page/standing-note';
import { StatusPill } from '#app/components/page/status-pill';
import { StudyLine } from '#app/components/page/study-line';
import { useLexicon } from '#app/components/page/use-lexicon';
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

/** The translation in its pane, and under it all that can be asked and read about the sentence. */
export function SentenceCard({ request, answer, entryId, studied, hasTapHint, better, onImprove }: SentenceCardProps) {
  const { t } = useTranslation('translate');
  const lexicon = useLexicon() ?? null;
  const { text, from, to } = request;
  const isTargetStudied = studied === to;
  const lines: readonly PhraseText[] = answer.written ?? [{ text: answer.text }];
  // Two texts for two kinds of people: each has its own label and its own buttons. One text alone gets no label,
  // there is nothing to choose, and "To a friend or a child" is wrong above "Will you marry me?".
  const isPaired = lines.length > 1;
  const studiedText = isTargetStudied ? lines.map((line) => line.text).join(' ') : text;
  const about = { kind: 'sentence', lang: studied, entryId } as const;
  /** What a model is asked about: the sentence of the language that the reader learns. */
  const anchor =
    isTargetStudied ?
      { ...about, text: answer.text, translation: text, translationLang: from }
    : { ...about, text, translation: answer.text, translationLang: to };
  const actionsFor = (translation: string) => (
    <>
      <ListenButton text={translation} lang={to} />
      <CopyButton text={translation} />
    </>
  );
  return (
    <>
      <WithNoteSlot>
        <AnswerCard label={t('answer')}>
          <div className="-mt-2 -mr-2 mb-1 flex min-h-11 items-center justify-between gap-2">
            <StatusPill tone="target">{nativeName(to)}</StatusPill>
            {!isPaired && <div className="flex shrink-0">{actionsFor(answer.text)}</div>}
          </div>
          {lines.map(({ text: translation, register }) => (
            <div key={translation} className={cn(isPaired && 'mb-2 border-t border-target-border/60 pt-1')}>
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
            <StudyLine
              key={text}
              text={text}
              lang={from}
              into={to}
              gloss={answer.text}
              entryId={entryId}
              size="small"
            />
          )}
          {hasTapHint && <p className="pt-1 pb-2 text-sm text-muted-foreground">{t('tapHint')}</p>}
          {answer.written !== null && <OwnSource isPhrase className="mt-3" />}
          <PivotLine answer={answer} to={to} />
          {better !== null && <BetterAnswerOffer direction={{ from, to }} better={better} onImprove={onImprove} />}
        </AnswerCard>
      </WithNoteSlot>
      <MoreCard>
        {answer.written !== null && <AlsoListed request={request} entryId={entryId} studied={studied} />}
        <CapableDeskActions
          key={`${entryId}:${from}:${to}:${text}`}
          source={text}
          from={from}
          to={to}
          studied={studied}
          shown={[{ text: answer.text, source: answer.written !== null ? 'phrase' : 'guess' }]}
          isWord={false}
          noteAnchor={anchor}
          translation={answer.text}
          lexicon={lexicon}
        />
        <SentenceHelp anchor={anchor} second={null} />
        <RuleLinks text={studiedText} lang={studied} />
        <StandingNote entryId={entryId} />
        <AskSlot anchor={anchor} />
      </MoreCard>
    </>
  );
}
