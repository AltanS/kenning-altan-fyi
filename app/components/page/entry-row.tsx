import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { AnswerLayers } from '#app/components/page/answer-layers';
import { EntryNote } from '#app/components/page/entry-note';
import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { StarButton } from '#app/components/page/star-button';
import { StudyLine } from '#app/components/page/study-line';
import { useEscape } from '#app/components/page/use-escape';
import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { dayText } from '#app/lib/page/days';
import { answerOf, isWordEntry } from '#app/lib/page/entry-text';
import { entryAddress } from '#app/lib/page/fragment';
import { headOf, layerOf, learnerWord, type LearnerWord } from '#app/lib/page/learner-word';
import { studiedSide } from '#app/lib/page/pair';
import { usePageServices } from '#app/lib/page/services';
import { reportError } from '#app/lib/report-error';
import type { EntryRow as Entry } from '#app/lib/store/ports';
import { cn } from '#app/lib/utils';

export interface EntryRowProps {
  entry: Entry;
  /** The newest other day of the same lookup. */
  otherDay: string | null;
  today: string;
  ui: Lang;
  active: Lang | null;
  isCovered?: boolean;
  onReveal?: () => void;
}

function FullEntryLink({ entry }: { entry: Entry }) {
  const { t } = useTranslation('word');
  return (
    <Link
      to={entryAddress(entry)}
      className="ml-2 inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline"
    >
      {t('fullEntry')}
    </Link>
  );
}

interface FoundWord {
  answer: WordAnswer;
  word: LearnerWord | null;
}

/** Looking at an old entry again is reading, not a lookup, so it writes nothing. */
function useFoundWord({ query, from, to }: Entry, studied: Lang, round: number): FoundWord | null {
  const { lookUp, lexicon } = usePageServices();
  const [found, setFound] = useState<FoundWord | null>(null);
  useEffect(() => {
    let isOpen = true;
    const read = async (): Promise<void> => {
      const [answer, list] = await Promise.all([lookUp({ surface: query, lang: from, into: to }), lexicon()]);
      if (isOpen) setFound({ answer, word: learnerWord({ answer, studied, conceptId: null, lexicon: list }) });
    };
    read().catch((cause: Error) => reportError(cause, { operation: 'open-entry' }));
    return () => {
      isOpen = false;
    };
  }, [lookUp, lexicon, query, from, to, studied, round]);
  return found;
}

function OpenWord({ entry, studied }: { entry: Entry; studied: Lang }) {
  const { t } = useTranslation('word');
  const [round, setRound] = useState(0);
  const found = useFoundWord(entry, studied, round);
  const head = found === null ? null : layerOf(found.answer, 'list');
  return (
    <div className="mt-1 rounded-lg bg-muted p-4 dark:**:border-foreground/20" aria-busy={found === null}>
      <div className="-mt-1.5 -mr-2 flex items-start gap-1">
        <p className="min-w-0 flex-1 pt-1.5">
          <b lang={entry.from} className="mr-2 font-mono text-xl font-semibold tracking-tight wrap-anywhere">
            {head === null ? entry.query : headOf(head)}
          </b>
          {head !== null && <span className="text-sm text-muted-foreground">{t(`pos.${head.pos}`)}</span>}
        </p>
        {found?.word && <StarButton word={found.word} entryId={entry.id} context={null} />}
        <ListenButton text={entry.query} lang={entry.from} />
      </div>
      {found === null && <p className="mt-2 text-sm text-muted-foreground">{t('lookingUp')}</p>}
      {found !== null && <AnswerLayers answer={found.answer} onArrived={() => setRound(round + 1)} />}
    </div>
  );
}

function OpenSentence({ entry, studied }: { entry: Entry; studied: Lang }) {
  const { query, from, to, id } = entry;
  const answer = answerOf(entry);
  const isTargetStudied = studied === to && answer !== null;
  const line =
    isTargetStudied ?
      { text: answer, lang: to, gloss: query, into: from }
    : { text: query, lang: from, gloss: answer, into: to };
  const other = line.gloss !== null && (
    <p lang={line.into} className="text-[1.0625rem] wrap-anywhere">
      {line.gloss}
    </p>
  );
  return (
    <>
      {isTargetStudied && other}
      <StudyLine text={line.text} lang={line.lang} into={line.into} gloss={line.gloss} entryId={id} size="small" />
      {!isTargetStudied && other}
    </>
  );
}

/** One line of the page. Closed it is quiet, opened in place its words can be tapped again. */
export function EntryRow({ entry, otherDay, today, ui, active, isCovered = false, onReveal }: EntryRowProps) {
  const { t, i18n } = useTranslation(['translate', 'notebook']);
  const [isOpen, setIsOpen] = useState(false);
  const row = useRef<HTMLElement>(null);
  const head = useRef<HTMLButtonElement>(null);
  const bodyId = useId();
  const answer = answerOf(entry);
  const studied = studiedSide(entry, { active, ui });
  const isWord = isWordEntry(entry);
  const isAnswerCovered = isCovered && !isOpen && answer !== null;

  useEscape(row, isOpen, () => {
    setIsOpen(false);
    head.current?.focus();
  });

  return (
    <article ref={row} className="border-t last:border-b">
      <button
        ref={head}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? bodyId : undefined}
        aria-label={isOpen ? entry.query : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          '-mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[1fr_auto] items-baseline gap-x-3 rounded-md px-2 text-left outline-none hover:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/50',
          isOpen ? 'min-h-11 items-center' : 'min-h-14 py-2.5',
          isAnswerCovered && 'min-h-11 pb-0',
        )}
      >
        <span
          lang={entry.from}
          className={cn('line-clamp-3 min-w-0 font-medium wrap-anywhere', isOpen && 'invisible h-0')}
        >
          {entry.query}
        </span>
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {entry.from} → {entry.to}
        </span>
        {!isOpen && !isAnswerCovered && answer !== null && (
          <span
            lang={entry.to}
            className="col-span-2 line-clamp-3 min-w-0 text-[0.9375rem] text-muted-foreground wrap-anywhere"
          >
            {answer}
          </span>
        )}
      </button>
      {isAnswerCovered && (
        <button
          type="button"
          className="relative mt-0.5 mb-2.5 min-h-8 rounded-md border border-dashed border-brand-ink/50 px-3 text-[0.8125rem] outline-none after:absolute after:-inset-2 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label={t('notebook:uncoverWord', { word: entry.query })}
          onClick={onReveal}
        >
          {t('notebook:uncover')}
        </button>
      )}
      {isOpen && (
        <div id={bodyId} className="pb-3">
          {isWord ?
            <OpenWord entry={entry} studied={studied} />
          : <OpenSentence entry={entry} studied={studied} />}
          {otherDay !== null && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('lookedUpAlso', { day: dayText(otherDay, { today, language: i18n.language }) })}
            </p>
          )}
          <EntryNote
            entryId={entry.id}
            before={
              <>
                {!isWord && (
                  <ListenButton
                    text={studied === entry.to ? (answer ?? entry.query) : entry.query}
                    lang={studied === entry.to && answer !== null ? entry.to : entry.from}
                  />
                )}
                {answer !== null && <CopyButton text={answer} />}
              </>
            }
            after={<FullEntryLink entry={entry} />}
          />
        </div>
      )}
    </article>
  );
}
