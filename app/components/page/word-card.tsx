import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AnswerCard } from '#app/components/page/answer-card';
import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { PracticeFoot } from '#app/components/page/practice-foot';
import { SourceMark } from '#app/components/page/source-mark';
import { StarButton } from '#app/components/page/star-button';
import { useAttempt } from '#app/components/page/use-attempt';
import { useLexicon } from '#app/components/page/use-lexicon';
import { DeviceLayer, Forms, GuessLayer, Senses } from '#app/components/page/word-layers';
import type { ListSense, WordAnswer } from '#app/lib/dictionary/contracts';
import { plain, type Lang } from '#app/lib/lang';
import { headOf, layerOf, learnerWord, listMeanings, type LearnerWord } from '#app/lib/page/learner-word';
import { pickMeaning } from '#app/lib/page/record';
import { useStore } from '#app/lib/store/use-live';

export interface WordCardProps {
  answer: WordAnswer;
  word: LearnerWord | null;
  entryId: string;
  studied: Lang;
}

interface PickProps {
  senses: readonly ListSense[];
  picked: string | null;
  lang: Lang;
  into: Lang;
  onPick: (conceptId: string) => void;
}

/** A word with two meanings is two cards in practice. The reader says which one they met. */
function MeaningPick({ senses, picked, lang, into, onPick }: PickProps) {
  const { t } = useTranslation('word');
  const name = useId();
  return (
    <fieldset className="mt-2">
      <legend className="text-sm">{t('meaningPick')}</legend>
      {senses.map((sense) => (
        <label key={sense.conceptId} className="grid cursor-pointer grid-cols-[1.25rem_1fr] gap-2.5 py-2.5">
          <input
            type="radio"
            name={name}
            value={sense.conceptId}
            checked={sense.conceptId === picked}
            onChange={() => onPick(sense.conceptId)}
            className="mt-1 size-4.5 accent-primary"
          />
          <span>
            <span lang={into} className="font-mono text-lg font-semibold">
              {sense.gloss}
            </span>
            {sense.hint !== null && <span className="text-sm text-muted-foreground"> {sense.hint}</span>}
            {sense.example !== null && (
              <>
                <span lang={lang} className="block">
                  {plain(sense.example.target)}
                </span>
                <span lang={into} className="block text-sm text-muted-foreground">
                  {sense.example.gloss}
                </span>
              </>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** One word: what each source says, each under its own mark. */
export function WordCard({ answer, word: first, entryId, studied }: WordCardProps) {
  const { t } = useTranslation(['word', 'translate']);
  const store = useStore();
  const attempt = useAttempt();
  const lexicon = useLexicon();
  const [picked, setPicked] = useState(first?.conceptId ?? null);
  const { surface, lang, into } = answer;
  const word = picked === null ? first : learnerWord({ answer, studied, conceptId: picked, lexicon: lexicon ?? null });
  const list = layerOf(answer, 'list');
  const meanings = listMeanings(answer);
  const device = layerOf(answer, 'device');
  const guess = layerOf(answer, 'guess');
  const head = list === null ? surface : headOf(list);
  const details = list === null ? [] : [t(`word:pos.${list.pos}`)];
  const copied =
    meanings.length > 0 ?
      meanings.map((meaning) => meaning.gloss).join('; ')
    : (device?.translations.join(', ') ?? guess?.text ?? '');

  const pick = (conceptId: string): void => {
    setPicked(conceptId);
    const next = learnerWord({ answer, studied, conceptId, lexicon: lexicon ?? null });
    if (next !== null) attempt('pick-meaning', () => pickMeaning(store, next));
  };

  return (
    <AnswerCard label={t('translate:answer')}>
      <div className="-mt-2.5 -mr-2 flex items-start gap-1">
        <p
          lang={lang}
          className="min-w-0 flex-1 pt-1.5 font-mono text-[1.625rem] leading-snug font-semibold tracking-tight wrap-anywhere"
        >
          {head}
        </p>
        {word !== null && <StarButton word={word} entryId={entryId} context={null} />}
        <ListenButton text={word !== null && word.lang === into ? word.lemma : head} lang={word?.lang ?? lang} />
        <CopyButton text={copied} />
      </div>
      {details.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {details.join(', ')}
          {list !== null && list.plural !== null && (
            <>
              , {t('word:plural')}{' '}
              <span lang={lang} className="font-mono">
                {list.plural}
              </span>
            </>
          )}
        </p>
      )}
      {list === null && <p className="mt-1 text-sm text-muted-foreground">{t('word:notInList', { word: surface })}</p>}
      {list !== null && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
            <SourceMark source="list" />
            <span className="text-xs text-muted-foreground">{t('word:sourceListHint')}</span>
          </div>
          {meanings.length > 1 ?
            <MeaningPick senses={meanings} picked={picked} lang={lang} into={into} onPick={pick} />
          : <Senses senses={meanings} lang={lang} into={into} />}
          <Forms forms={answer.forms} lang={lang} />
        </>
      )}
      {device !== null && <DeviceLayer layer={device} into={into} className="mt-4 border-t pt-4" />}
      {guess !== null && <GuessLayer layer={guess} into={into} isMarkFirst className="mt-4 border-t pt-4" />}
      {word !== null && <PracticeFoot word={word} className="mt-4" />}
    </AnswerCard>
  );
}
