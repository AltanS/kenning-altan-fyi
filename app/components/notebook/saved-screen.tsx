import { useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { Link } from '#app/components/link';
import { usePracticeStates, type PracticeRow } from '#app/components/page/use-practice-states';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { Switch } from '#app/components/ui/switch';
import { writeFragment } from '#app/lib/shell/contract';
import { useLive, useStore } from '#app/lib/store/use-live';
import { EmptyPage } from './empty-page';
import { filterFragment, readFilterFragment } from './list-address';
import { ListBar } from './list-bar';
import { loadSavedPage } from './load-saved';
import { NotebookViews } from './notebook-views';
import { createList, deleteList, deleteWord, moveToList, removeFromList, renameList, toggleStar, writeNote } from './saved-actions';
import { practisedAs, selectWords, type ListFilter, type SavedWord, type SortOrder } from './saved-model';
import { SavedWordEntry } from './saved-word-entry';
import { runUndoable, runWrite } from './undo-toast';

/** Covering is a way of reading, not a test: it keeps nothing and writes no review event. */
function useCover() {
  const [isCovered, setIsCovered] = useState(false);
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  return {
    isCovered,
    covers: (key: string) => isCovered && !revealed.has(key),
    reveal: (key: string) => setRevealed((keys) => new Set([...keys, key])),
    setCovered: (next: boolean) => {
      setIsCovered(next);
      setRevealed(new Set());
    },
  };
}

/** null while it is read. A word that never went into practice is out of it too. */
function statusOf(word: SavedWord, practised: ReadonlyMap<string, PracticeRow> | null): PracticeRow['now'] {
  if (practised === null) return null;
  const row = practised.get(practisedAs(word) ?? '');
  return row === undefined ? { state: 'out' } : row.now;
}

export function SavedScreen() {
  const { t } = useTranslation('notebook');
  const store = useStore();
  const page = useLive(
    useCallback(() => loadSavedPage({ store }), [store]),
    null,
  );
  const practised = usePracticeStates(useMemo(() => (page?.words ?? []).flatMap((word) => practisedAs(word) ?? []), [page]));
  // The filter lives in the address fragment, so a list has its own address.
  const chosen = readFilterFragment(useLocation().hash);
  const navigate = useNavigate();
  const setFilter = (next: ListFilter) => void navigate({ hash: filterFragment(next) }, { replace: true, preventScrollReset: true });
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<SortOrder>('newest');
  const cover = useCover();
  const coverId = useId();

  if (page === null) {
    // The switch stands where it will stand, so the answer moves nothing.
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4" aria-busy="true">
        <NotebookViews current="saved" />
      </div>
    );
  }

  const { lists, words } = page;
  // A list that was deleted, here or in another tab, falls back to everything.
  const filter: ListFilter = chosen.kind === 'list' && !lists.some((list) => list.id === chosen.listId) ? { kind: 'all' } : chosen;
  const shown = selectWords({ words, filter, query, order });
  const listId = filter.kind === 'list' ? filter.listId : null;
  const notice = { undoLabel: t('undo'), failed: t('writeFailed') };

  const remove = (word: (typeof words)[number]) =>
    void runUndoable(() => deleteWord({ store, word }), { ...notice, done: t('deleted', { word: word.lemma }) });
  const star = (word: (typeof words)[number]) => {
    // Without a list, the star is all that holds the word here. Taking it away removes the row, so it gets an undo.
    if (word.favorite !== null && word.items.length === 0) return remove(word);
    void runWrite(() => toggleStar({ store, word }), t('writeFailed'));
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <NotebookViews current="saved" />
      {words.length === 0 && lists.length === 0 ? (
        <EmptyPage title={t('savedEmptyTitle')} body={t('savedEmptyBody')}>
          <Button asChild className="min-h-11">
            <Link to="/">{t('translateWord')}</Link>
          </Button>
        </EmptyPage>
      ) : (
        <>
          <Input
            type="search"
            className="min-h-11"
            aria-label={t('find')}
            placeholder={t('find')}
            value={query}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setQuery(event.target.value)}
          />
          <ListBar
            lists={lists}
            filter={filter}
            hasUnstarred={words.some((word) => word.favorite === null)}
            onFilter={setFilter}
            onCreate={(name) => void runWrite(async () => setFilter({ kind: 'list', listId: await createList({ store, name }) }), t('writeFailed'))}
            onRename={(list, name) => void runWrite(() => renameList({ store, list, name }), t('writeFailed'))}
            onDelete={(list) =>
              void runUndoable(() => deleteList({ store, listId: list.id }), { ...notice, done: t('listDeleted', { list: list.name }) })
            }
          />
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <div className="flex min-h-11 items-center gap-3">
              <Switch id={coverId} checked={cover.isCovered} onCheckedChange={cover.setCovered} className="relative after:absolute after:-inset-3.5" />
              <Label htmlFor={coverId} className="py-3 font-normal">
                {t('cover')}
              </Label>
            </div>
            <Select value={order} onValueChange={(next) => setOrder(next === 'az' ? 'az' : 'newest')}>
              <SelectTrigger aria-label={t('sort')} className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest" className="min-h-11">{t('sortNewest')}</SelectItem>
                <SelectItem value="az" className="min-h-11">{t('sortAz')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <ul className="border-t">
            {shown.map((word) => (
              <SavedWordEntry
                key={word.key}
                word={word}
                status={statusOf(word, practised)}
                lists={lists}
                listId={listId}
                isCovered={cover.covers(word.key)}
                onReveal={() => cover.reveal(word.key)}
                onStar={() => star(word)}
                onMove={(list) =>
                  void runUndoable(() => moveToList({ store, word, listId: list.id }), { ...notice, done: t('moved', { list: list.name }) })
                }
                onRemoveFromList={(from) =>
                  void runUndoable(() => removeFromList({ store, word, listId: from }), { ...notice, done: t('removedFromList') })
                }
                onDelete={() => remove(word)}
                onNote={(place, note) => void runWrite(() => writeNote({ store, place, note }), t('writeFailed'))}
              />
            ))}
          </ul>
          {shown.length === 0 && query.trim() === '' && <p className="text-muted-foreground">{t('listEmpty')}</p>}
          {shown.length === 0 && query.trim() !== '' && (
            <div>
              <p>{t('noMatchTitle', { query: query.trim() })}</p>
              {/* The text goes into the fragment, which a browser never sends. */}
              <Link className="inline-flex min-h-11 items-center underline underline-offset-4" to={`/${writeFragment({ q: query.trim(), from: 'detect', to: null })}`}>
                {t('noMatchAction')}
              </Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
