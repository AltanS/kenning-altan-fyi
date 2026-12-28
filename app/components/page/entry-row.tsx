import { Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { runUndoable } from '#app/components/notebook/undo-toast';
import { deleteEntry } from '#app/components/page/delete-entry';
import { EntryNote } from '#app/components/page/entry-note';
import { CopyButton, IconButton, ListenButton } from '#app/components/page/icon-button';
import { OpenWord } from '#app/components/page/open-word';
import { LangBadge } from '#app/components/page/status-pill';
import { StudyLine } from '#app/components/page/study-line';
import { useEscape } from '#app/components/page/use-escape';
import type { Lang } from '#app/lib/lang';
import { dayText } from '#app/lib/page/days';
import { answerOf, isWordEntry } from '#app/lib/page/entry-text';
import { entryAddress } from '#app/lib/page/fragment';
import { studiedSide } from '#app/lib/page/pair';
import type { EntryRow as Entry } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

export interface EntryRowProps {
  entry: Entry;
  /** The reader's own line on it. */
  note: string | null;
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

function OpenSentence({ entry, studied }: { entry: Entry; studied: Lang }) {
  const { query, from, to, id } = entry;
  const answer = answerOf(entry);
  const isTargetStudied = studied === to && answer !== null;
  const line =
    isTargetStudied ?
      { text: answer, lang: to, gloss: query, into: from }
    : { text: query, lang: from, gloss: answer, into: to };
  const other = line.gloss !== null && (
    <p lang={line.into} className="text-[1.0625rem] whitespace-pre-line wrap-anywhere">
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

/** The keyboard goes to a neighbour, because the row it stands on is about to go. */
function focusNeighbour(row: HTMLElement | null): void {
  const neighbour = [row?.nextElementSibling, row?.previousElementSibling].find((element) =>
    element?.matches('article'),
  );
  neighbour?.querySelector('button')?.focus();
}

function DeleteEntryButton({ entry, hasNote, onDelete }: { entry: Entry; hasNote: boolean; onDelete: () => void }) {
  const { t } = useTranslation(['translate', 'notebook']);
  const store = useStore();
  const remove = (): void => {
    onDelete();
    void runUndoable(() => deleteEntry(store, entry.id), {
      done: t(hasNote ? 'entryAndNoteDeleted' : 'entryDeleted'),
      undoLabel: t('notebook:undo'),
      failed: t('notebook:writeFailed'),
    });
  };
  return (
    <IconButton aria-label={t('deleteEntry')} className="ml-auto" onClick={remove}>
      <Trash2 className="size-4.5" aria-hidden="true" />
    </IconButton>
  );
}

/** One card of the page. Closed it is quiet, opened in place its words can be tapped again. */
export function EntryRow({ entry, note, otherDay, today, ui, active, isCovered = false, onReveal }: EntryRowProps) {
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
    <article
      ref={row}
      className={cn(
        'min-w-0 rounded-xl border bg-card px-4 shadow-xs',
        isOpen ? 'border-border-strong shadow-sm lg:col-span-2' : 'hover:border-border-strong',
      )}
    >
      <button
        ref={head}
        type="button"
        aria-expanded={isOpen}
        aria-controls={isOpen ? bodyId : undefined}
        aria-label={isOpen ? entry.query : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          '-mx-4 grid w-[calc(100%+2rem)] cursor-pointer grid-cols-[1fr_auto] items-baseline gap-x-3 rounded-xl px-4 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
          isOpen ? 'min-h-11 items-center' : 'min-h-14 py-2.5',
          isAnswerCovered && 'min-h-11 pb-0',
        )}
      >
        <span
          lang={entry.from}
          className={cn(
            'line-clamp-3 min-w-0 font-medium whitespace-pre-line wrap-anywhere',
            isOpen && 'invisible h-0',
          )}
        >
          {entry.query}
        </span>
        <LangBadge>
          {entry.from} → {entry.to}
        </LangBadge>
        {!isOpen && !isAnswerCovered && answer !== null && (
          <span
            lang={entry.to}
            className="col-span-2 line-clamp-3 min-w-0 text-[0.9375rem] whitespace-pre-line text-muted-foreground wrap-anywhere"
          >
            {answer}
          </span>
        )}
        {/* A note often holds the meaning, so it is covered with it. */}
        {!isOpen && !isAnswerCovered && note !== null && (
          <span className="col-span-2 mt-0.5 line-clamp-2 min-w-0 text-sm whitespace-pre-line wrap-anywhere">
            <span className="text-muted-foreground">{t('yourNote')}:</span> {note}
          </span>
        )}
      </button>
      {isAnswerCovered && (
        <button
          type="button"
          className="relative mt-0.5 mb-2.5 min-h-8 rounded-md border border-dashed border-target bg-target-subtle px-3 text-[0.8125rem] text-target outline-none after:absolute after:-inset-2 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          aria-label={t('notebook:uncoverWord', { word: entry.query })}
          onClick={onReveal}
        >
          {t('notebook:uncover')}
        </button>
      )}
      {isOpen && (
        <div id={bodyId} className="pb-3">
          {isWord ?
            <OpenWord
              surface={entry.query}
              lang={entry.from}
              into={entry.to}
              studied={studied}
              entryId={entry.id}
              isLookup={false}
            />
          : <OpenSentence entry={entry} studied={studied} />}
          {otherDay !== null && (
            <p className="mt-1 text-xs text-muted-foreground">
              {t('lookedUpAlso', { day: dayText(otherDay, { today, language: i18n.language }) })}
            </p>
          )}
          <EntryNote
            entryId={entry.id}
            actions={{
              before: (
                <>
                  {/* A word has its buttons beside it, in the part above. */}
                  {!isWord && (
                    <ListenButton
                      text={studied === entry.to ? (answer ?? entry.query) : entry.query}
                      lang={studied === entry.to && answer !== null ? entry.to : entry.from}
                    />
                  )}
                  {!isWord && answer !== null && <CopyButton text={answer} />}
                </>
              ),
              after: (
                <>
                  <FullEntryLink entry={entry} />
                  <DeleteEntryButton
                    entry={entry}
                    hasNote={note !== null}
                    onDelete={() => focusNeighbour(row.current)}
                  />
                </>
              ),
            }}
          />
        </div>
      )}
    </article>
  );
}
