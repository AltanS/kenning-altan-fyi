/**
 * What a looked-up word means. On the card of the answer, and in a row of the notebook that is opened again.
 *
 * THE ANSWER COMES FIRST. The reader has typed the word and sees it in the box, so the translation is the large line
 * and the typed word a small one. The studied word can be either of them: who learns Turkish types "station" to say
 * it, and "istasyon" to understand it. So Star and Listen stand beside the word of the studied language, wherever
 * that is, and Copy beside the translation.
 */
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { OwnSource } from '#app/components/page/source-mark';
import { StarButton } from '#app/components/page/star-button';
import { DeviceLayer, DeviceNote, Forms, GuessLayer, GuessNote } from '#app/components/page/word-layers';
import { Meaning, Translation, TypedWord } from '#app/components/page/word-meaning';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { addedLayers, headOf, listMeanings, shownWord, type LearnerWord } from '#app/lib/page/learner-word';

export interface WordBodyProps {
  answer: WordAnswer;
  lexicon: Lexicon | null;
  studied: Lang;
  /** What the reader learns here, with the meaning that counts. null when there is nothing to learn. */
  word: LearnerWord | null;
  entryId: string;
  /** Left out where the reader only reads: then no meaning can be picked. */
  onPick?: (conceptId: string) => void;
}

/** The buttons that stand beside each of the two words. */
interface Actions {
  ofTranslation: (text: string) => ReactNode;
  ofTyped: (text: string) => ReactNode;
}

function actionsFor({ answer: { lang, into }, studied, word, entryId }: WordBodyProps): Actions {
  const study = (text: string): ReactNode => (
    <>
      {word !== null && <StarButton word={word} entryId={entryId} context={null} />}
      <ListenButton text={text} lang={studied} />
    </>
  );
  return {
    ofTranslation: (text) => (
      <>
        {studied === into && study(text)}
        <CopyButton text={text} />
      </>
    ),
    ofTyped: (text) => (studied === lang ? study(text) : null),
  };
}

/** The word list knows the word. A word with two meanings is two cards in practice, so the reader marks one. */
function Listed(props: WordBodyProps) {
  const { answer, lexicon, studied, word, onPick } = props;
  const { t } = useTranslation('word');
  const name = useId();
  const { lang, into } = answer;
  const { ofTranslation, ofTyped } = actionsFor(props);
  const meanings = listMeanings(answer);
  const isAlone = meanings.length === 1;
  const marked = word?.conceptId ?? meanings[0]?.conceptId;
  const pickOf = (conceptId: string) =>
    onPick === undefined || isAlone ?
      undefined
    : { name, isPicked: conceptId === marked, onPick: () => onPick(conceptId) };
  const canPick = onPick !== undefined && !isAlone;

  const words = answer.layers.map((layer) => {
    if (layer.source !== 'list') return null;
    const { lemma, pos, plural, senses } = layer;
    const isMarked = senses.some((sense) => sense.conceptId === marked);
    const head = headOf(layer);
    const typed = (
      <TypedWord head={head} lang={lang} pos={pos} plural={plural}>
        {isMarked ? ofTyped(head) : null}
      </TypedWord>
    );
    const isOne = senses.length === 1;
    return (
      <div key={`${pos} ${lemma}`} className="not-first:mt-2 not-first:border-t not-first:pt-2">
        {senses.map((sense) => {
          const shown = shownWord(sense, { into, studied, lexicon });
          return (
            <Meaning
              key={sense.conceptId}
              sense={sense}
              shown={shown}
              lang={lang}
              into={into}
              isAlone={isAlone}
              pick={pickOf(sense.conceptId)}
              actions={sense.conceptId === marked ? ofTranslation(shown.text) : null}
              typed={isOne ? typed : null}
            />
          );
        })}
        {/* At the left edge, so that it does not look like a line of the last meaning. */}
        {!isOne && <div className="mt-1">{typed}</div>}
      </div>
    );
  });

  if (!canPick) return words;
  return (
    <fieldset aria-labelledby={`${name}-what`}>
      {words}
      <p id={`${name}-what`} className="mt-2 text-sm text-muted-foreground">
        {t('meaningPick')}
      </p>
    </fieldset>
  );
}

/** The word list does not know the word. The file of the reader answers, or the engine makes a guess that looks like one. */
function NotListed(props: WordBodyProps) {
  const { answer } = props;
  const { t } = useTranslation('word');
  const { surface, into } = answer;
  const { ofTranslation, ofTyped } = actionsFor(props);
  const { device, guess } = addedLayers(answer);
  const [first = '', ...others] = device?.translations ?? [];
  return (
    <>
      {device !== null && (
        <>
          <Translation shown={{ text: first, others }} lang={into} isAlone>
            {ofTranslation(first)}
          </Translation>
          <DeviceNote layer={device} className="mt-2" />
        </>
      )}
      {device === null && guess !== null && (
        <>
          <Translation shown={{ text: guess.text, others: [] }} lang={into} isAlone isGuess>
            {ofTranslation(guess.text)}
          </Translation>
          <GuessNote className="mt-1" />
        </>
      )}
      <div className="mt-2 -mr-2 flex min-h-11 items-center gap-2">
        <p className="min-w-0 flex-1 text-sm wrap-anywhere">{t('notInList', { word: surface })}</p>
        <div className="flex shrink-0">{ofTyped(surface)}</div>
      </div>
      {device !== null && guess !== null && <GuessLayer layer={guess} into={into} className="mt-3 border-t pt-3" />}
    </>
  );
}

export function WordBody(props: WordBodyProps) {
  const { layers, forms, lang, into } = props.answer;
  if (!layers.some((layer) => layer.source === 'list')) return <NotListed {...props} />;
  const { device, guess } = addedLayers(props.answer);
  return (
    <>
      <Listed {...props} />
      <Forms forms={forms} lang={lang} className="mt-3" />
      <OwnSource className="mt-3" />
      {device !== null && <DeviceLayer layer={device} into={into} className="mt-4 border-t pt-4" />}
      {guess !== null && <GuessLayer layer={guess} into={into} className="mt-4 border-t pt-4" />}
    </>
  );
}
