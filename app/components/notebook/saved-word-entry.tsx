import { FolderInput, FolderMinus, Star, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ItemActionsMenu } from '#app/components/item-actions-menu';
import { Button } from '#app/components/ui/button';
import type { ListRow } from '#app/lib/store/ports';
import { cn } from '#app/lib/utils';
import type { PracticeStatus, SavedWord } from './saved-model';

export interface SavedWordEntryProps {
  word: SavedWord;
  status: PracticeStatus;
  lists: readonly ListRow[];
  /** The list being looked at, when the page is filtered to one. */
  listId: string | null;
  isCovered: boolean;
  onReveal: () => void;
  onStar: () => void;
  onMove: (list: ListRow) => void;
  onRemoveFromList: (listId: string) => void;
  onDelete: () => void;
}

function StatusText({ status }: { status: PracticeStatus }) {
  const { t } = useTranslation('notebook');
  if (status.kind === 'days') return <>{t('inPractice', { days: status.days })}</>;
  if (status.kind === 'tomorrow') return <>{t('tomorrow')}</>;
  if (status.kind === 'today') return <>{t('dueToday')}</>;
  if (status.kind === 'waiting') return <>{t('waiting')}</>;
  return <>{t('notPractised')}</>;
}

/** One ruled row: the word, when it comes back, its meaning, the star and the menu. */
export function SavedWordEntry(props: SavedWordEntryProps) {
  const { word, status, lists, listId, isCovered, onReveal, onStar, onMove, onRemoveFromList, onDelete } = props;
  const { t } = useTranslation('notebook');
  const canStar = word.favorite !== null || (word.from !== null && word.to !== null);

  return (
    <li className="flex items-center gap-1 border-b">
      <div className="min-w-0 flex-1 py-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <span lang={word.from ?? undefined} className="min-w-0 text-base font-medium wrap-anywhere">
            {word.lemma}
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            <StatusText status={status} />
          </span>
        </div>
        {/* The covered and the shown meaning take the same height, so uncovering moves nothing. */}
        <div className="flex min-h-8 items-center">
          {isCovered ? (
            <button
              type="button"
              className="relative min-h-8 rounded-md border border-dashed border-brand-ink/50 px-3 text-[0.8125rem] outline-none after:absolute after:-inset-1.5 focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
      </div>
      <Button
        type="button"
        variant="ghost"
        className="size-11 shrink-0"
        disabled={!canStar}
        aria-pressed={word.favorite !== null}
        aria-label={t('star', { word: word.lemma })}
        onClick={onStar}
      >
        <Star className={cn('size-[1.125rem]', word.favorite !== null && 'fill-current')} aria-hidden="true" />
      </Button>
      <ItemActionsMenu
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
          { kind: 'button', key: 'delete', label: t('delete'), icon: Trash2, destructive: true, onSelect: onDelete },
        ]}
      />
    </li>
  );
}
