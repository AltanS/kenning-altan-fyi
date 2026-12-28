import { FolderInput, FolderMinus, NotebookPen, PencilLine, Star, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ItemActionsMenu } from '#app/components/item-actions-menu';
import { Link } from '#app/components/link';
import { AskBox } from '#app/components/model/ask-slot';
import { isHeldFor } from '#app/components/model/held-question';
import { HINT_BOX } from '#app/components/model/hint-box';
import { PracticeWhen } from '#app/components/page/practice-when';
import { LangBadge } from '#app/components/page/status-pill';
import { Button } from '#app/components/ui/button';
import { writeFragment } from '#app/lib/shell/contract';
import type { PracticeState } from '#app/lib/page/practice-mark';
import type { ListRow } from '#app/lib/store/ports';
import { cn } from '#app/lib/utils';
import { NoteForm } from './note-form';
import { notePlace, notesOf, practisedAs, type NotePlace, type SavedWord } from './saved-model';

export interface SavedWordEntryProps {
  word: SavedWord;
  /** null while the plan is made. */
  status: PracticeState | null;
  lists: readonly ListRow[];
  /** The list being looked at, when the page is filtered to one. */
  listId: string | null;
  isCovered: boolean;
  onReveal: () => void;
  onStar: () => void;
  onMove: (list: ListRow) => void;
  onRemoveFromList: (listId: string) => void;
  onDelete: () => void;
  onNote: (place: NotePlace, note: string) => void;
}

/** One card: the word, when it comes back, its meaning, the star and the menu. */
export function SavedWordEntry(props: SavedWordEntryProps) {
  const { word, status, lists, listId, isCovered, onReveal, onStar, onMove, onRemoveFromList, onDelete, onNote } = props;
  const { t } = useTranslation(['notebook', 'tutor']);
  const canStar = word.favorite !== null || (word.from !== null && word.to !== null);
  /** The note as it was when its field was opened. The row can change while the reader writes. */
  const [editing, setEditing] = useState<NotePlace | null>(null);
  const anchor =
    word.from === null
      ? null
      : ({ kind: 'word', lang: word.from, lemma: word.lemma, itemId: practisedAs(word), conceptId: null } as const);
  /**
   * How often "Ask about this word" was tapped. 0: the box was never open, and nothing of it is drawn. A question that
   * comes back from a sign-in opens it by itself.
   */
  const [asks, setAsks] = useState(() => (anchor !== null && isHeldFor(anchor) ? 1 : 0));
  const notes = notesOf(word, listId);
  const editable = notePlace(word, listId);
  // The text goes into the fragment, which a browser never sends.
  const lookup = `/${writeFragment({ q: word.lemma, from: word.from ?? 'detect', to: word.to })}`;

  // A field or a box needs the whole width of the page.
  const isWide = editing !== null || (asks > 0 && anchor !== null);

  return (
    <li
      className={cn(
        'flex min-w-0 flex-wrap items-start gap-x-1 rounded-xl border bg-card px-4 shadow-xs',
        isWide ? 'border-border-strong shadow-sm lg:col-span-2' : 'hover:border-border-strong',
      )}
    >
      {/* The word and its cover are two places to tap, 44 px each, and neither lies on the other. */}
      <div className="min-w-0 flex-1 pt-4 pb-3">
        {/* The pill goes under the word when both do not fit in one line. */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
            <Link
              to={lookup}
              lang={word.from ?? undefined}
              className="relative min-w-0 rounded-sm text-base font-medium wrap-anywhere underline-offset-4 outline-none after:absolute after:-inset-x-1 after:-top-4 after:-bottom-1 after:min-w-11 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {word.lemma}
            </Link>
            {word.from !== null && word.to !== null && (
              <LangBadge>
                {word.from} → {word.to}
              </LangBadge>
            )}
          </span>
          {status !== null && (
            <span className="max-w-full tabular-nums">
              <PracticeWhen now={status} />
            </span>
          )}
        </div>
        {/* The covered and the shown meaning take the same height, so uncovering moves nothing. */}
        <div className="mt-1.5 flex min-h-8 items-center">
          {isCovered ? (
            <button
              type="button"
              className="relative min-h-8 rounded-md border border-dashed border-target bg-target-subtle px-3 text-[0.8125rem] text-target outline-none after:absolute after:-inset-x-1.5 after:-top-0.5 after:-bottom-3 focus-visible:ring-[3px] focus-visible:ring-ring/50"
              aria-label={t('uncoverWord', { word: word.lemma })}
              onClick={onReveal}
            >
              {t('uncover')}
            </button>
          ) : (
            <span lang={word.to ?? undefined} className="min-w-0 text-[0.9375rem] text-muted-foreground wrap-anywhere">
              {word.meaning}
            </span>
          )}
        </div>
        {/* A note often holds the meaning, so it is covered with it. */}
        {!isCovered && editing === null && notes.map((note) => (
          <p key={note} className="text-sm wrap-anywhere">
            <span className="text-muted-foreground">{t('note')}: </span>
            {note}
          </p>
        ))}
      </div>
      {/* The buttons stand beside the word, however long the note below it is. */}
      <Button
        type="button"
        variant="ghost"
        className="mt-1.5 size-11 shrink-0 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
        disabled={!canStar}
        aria-pressed={word.favorite !== null}
        aria-label={t('star', { word: word.lemma })}
        onClick={onStar}
      >
        <Star className={cn('size-[1.125rem]', word.favorite !== null && 'fill-current')} aria-hidden="true" />
      </Button>
      <ItemActionsMenu
        className="mt-1.5 sm:mt-3"
        label={t('actionsFor', { word: word.lemma })}
        actions={[
          ...lists
            .filter((list) => list.id !== listId)
            .map((list) => ({
              kind: 'button' as const,
              key: `move-${list.id}`,
              label: t('moveTo', { list: list.name }),
              icon: FolderInput,
              onSelect: () => onMove(list),
            })),
          listId === null
            ? null
            : {
                kind: 'button',
                key: 'remove-from-list',
                label: t('removeFromList'),
                icon: FolderMinus,
                onSelect: () => onRemoveFromList(listId),
              },
          anchor === null
            ? null
            : {
                kind: 'button',
                key: 'ask',
                label: t('tutor:ask.word'),
                icon: PencilLine,
                onSelect: () => setAsks(asks + 1),
              },
          editable === null
            ? null
            : {
                kind: 'button',
                key: 'note',
                label: t(editable.text === '' ? 'addNote' : 'editNote'),
                icon: NotebookPen,
                onSelect: () => setEditing(editable),
              },
          { kind: 'button', key: 'delete', label: t('delete'), icon: Trash2, destructive: true, onSelect: onDelete },
        ]}
      />
      {editing !== null && (
        <NoteForm
          word={word.lemma}
          initial={editing.text}
          onCancel={() => setEditing(null)}
          onSubmit={(note) => {
            setEditing(null);
            onNote(editing, note);
          }}
        />
      )}
      {asks > 0 && anchor !== null && <AskBox anchor={anchor} taps={asks} className={cn('mb-4 min-w-0 basis-full', HINT_BOX)} />}
    </li>
  );
}
