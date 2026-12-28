/** The filter chips of /saved and the small form that makes and renames a list. */
import { Plus } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import type { ListRow } from '#app/lib/store/ports';
import { cn } from '#app/lib/utils';
import type { ListFilter } from './saved-model';

function Chip({ isPressed, onClick, children }: { isPressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={isPressed}
      onClick={onClick}
      className={cn(
        'min-h-11 rounded-full border px-3.5 text-sm outline-none wrap-anywhere focus-visible:ring-[3px] focus-visible:ring-ring/50',
        isPressed ? 'border-target bg-target-subtle font-semibold text-target shadow-xs' : 'bg-card hover:border-border-strong',
      )}
    >
      {children}
    </button>
  );
}

function NameForm({ initial, submitLabel, onSubmit, onCancel }: { initial: string; submitLabel: string; onSubmit: (name: string) => void; onCancel: () => void }) {
  const { t } = useTranslation('notebook');
  const [name, setName] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.select(), []);

  function handleSubmit(event: FormEvent): void {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed !== '') onSubmit(trimmed);
  }

  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={handleSubmit}>
      <div className="flex min-w-0 basis-full flex-col gap-1 sm:flex-1 sm:basis-48">
        <Label htmlFor="list-name">{t('listName')}</Label>
        <Input ref={inputRef} id="list-name" className="min-h-11" value={name} autoComplete="off" onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onCancel();
          }}
        />
      </div>
      <Button type="submit" className="min-h-11" disabled={name.trim() === ''}>
        {submitLabel}
      </Button>
      <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
        {t('common:common.cancel')}
      </Button>
    </form>
  );
}

type Editing = 'new' | 'rename' | null;

export interface ListBarProps {
  lists: readonly ListRow[];
  filter: ListFilter;
  /** True when a word stands on a list without a star. Only then the star filter shows something else than "All". */
  hasUnstarred: boolean;
  onFilter: (filter: ListFilter) => void;
  onCreate: (name: string) => void;
  onRename: (list: ListRow, name: string) => void;
  onDelete: (list: ListRow) => void;
}

export function ListBar({ lists, filter, hasUnstarred, onFilter, onCreate, onRename, onDelete }: ListBarProps) {
  const { t } = useTranslation('notebook');
  const [editing, setEditing] = useState<Editing>(null);
  const selected = filter.kind === 'list' ? (lists.find((list) => list.id === filter.listId) ?? null) : null;

  return (
    <div className="flex flex-col gap-2">
      <fieldset className="flex min-w-0 flex-wrap gap-2">
        <legend className="sr-only">{t('filterLabel')}</legend>
        <Chip isPressed={filter.kind === 'all'} onClick={() => onFilter({ kind: 'all' })}>
          {t('all')}
        </Chip>
        {(hasUnstarred || filter.kind === 'starred') && (
          <Chip isPressed={filter.kind === 'starred'} onClick={() => onFilter({ kind: 'starred' })}>
            {t('starred')}
          </Chip>
        )}
        {lists.map((list) => (
          <Chip key={list.id} isPressed={selected?.id === list.id} onClick={() => onFilter({ kind: 'list', listId: list.id })}>
            {list.name}
          </Chip>
        ))}
        <button
          type="button"
          onClick={() => setEditing('new')}
          className="flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-3.5 text-sm outline-none hover:bg-surface-subtle focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Plus className="size-4" aria-hidden="true" />
          {t('newList')}
        </button>
      </fieldset>
      {editing === 'new' && (
        <NameForm
          initial=""
          submitLabel={t('create')}
          onCancel={() => setEditing(null)}
          onSubmit={(name) => {
            setEditing(null);
            onCreate(name);
          }}
        />
      )}
      {selected !== null && editing !== 'new' && editing !== 'rename' && (
        <div className="flex gap-4">
          <Button type="button" variant="link" className="min-h-11 px-0" onClick={() => setEditing('rename')}>
            {t('renameList')}
          </Button>
          <Button type="button" variant="link" className="min-h-11 px-0" onClick={() => onDelete(selected)}>
            {t('deleteList')}
          </Button>
        </div>
      )}
      {selected !== null && editing === 'rename' && (
        <NameForm
          key={selected.id}
          initial={selected.name}
          submitLabel={t('save')}
          onCancel={() => setEditing(null)}
          onSubmit={(name) => {
            setEditing(null);
            onRename(selected, name);
          }}
        />
      )}
    </div>
  );
}
