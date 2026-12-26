/** "/history": everything that was looked up, by day. */
import { useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { EmptyPage } from '#app/components/notebook/empty-page';
import { NotebookViews } from '#app/components/notebook/notebook-views';
import { ClearPages } from '#app/components/page/clear-pages';
import { DayList } from '#app/components/page/day-list';
import { useAttempt } from '#app/components/page/use-attempt';
import { useExplainLang } from '#app/components/page/use-unit-title';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import { Switch } from '#app/components/ui/switch';
import { byDay, newestDays, otherDays } from '#app/lib/page/days';
import { notesByEntry } from '#app/lib/page/entry-notes';
import { matchesEntry } from '#app/lib/page/entry-text';
import { writeFragment } from '#app/lib/shell/contract';
import { localDay } from '#app/lib/store/entry-id';
import { useLive, useStore } from '#app/lib/store/use-live';

/** Two thousand rows at once would make a phone wait. */
const STEP = 100;

/** Covering is a way of reading: it keeps nothing and is no answer in practice. */
function useCovered() {
  const [isOn, setIsOn] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  return {
    isOn,
    covers: (id: string) => isOn && !open.has(id),
    reveal: (id: string) => setOpen(new Set([...open, id])),
    turn: (next: boolean) => {
      setIsOn(next);
      setOpen(new Set());
    },
  };
}

function NoMatch({ search }: { search: string }) {
  const { t } = useTranslation('notebook');
  return (
    <div className="pt-4">
      <p className="wrap-anywhere">{t('noMatchTitle', { query: search })}</p>
      <Link
        to={`/${writeFragment({ q: search, from: 'detect', to: null })}`}
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline"
      >
        {t('noMatchAction')}
      </Link>
    </div>
  );
}

export function HistoryScreen() {
  const { t } = useTranslation(['notebook', 'practice', 'translate']);
  const ui = useExplainLang();
  const store = useStore();
  const attempt = useAttempt();
  const cover = useCovered();
  const coverId = useId();
  const [search, setSearch] = useState('');
  const [most, setMost] = useState(STEP);
  const kept = useLive(
    useCallback(async () => {
      const [entries, notes, me] = await Promise.all([
        store.rows.history.list(),
        store.rows.notes.list(),
        store.rows.profile.get('me'),
      ]);
      return { entries, notes: notesByEntry(notes), active: me?.kind === 'person' ? me.activeLang : null };
    }, [store]),
    null,
  );
  const entries = kept?.entries;
  const others = useMemo(() => otherDays(entries ?? []), [entries]);
  const found = useMemo(() => {
    const noteOf = (id: string): string | null => kept?.notes.get(id) ?? null;
    return byDay((kept?.entries ?? []).filter((entry) => matchesEntry(entry, { search, note: noteOf(entry.id) })));
  }, [kept, search]);

  if (kept === null) return <div className="mx-auto w-full max-w-2xl" aria-busy="true" />;
  if (kept.entries.length === 0) {
    return (
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <NotebookViews current="byDay" />
        <EmptyPage title={t('historyEmptyTitle')} body={t('historyEmptyBody')}>
          <Button asChild className="h-11">
            <Link to="/">{t('practice:emptyAction')}</Link>
          </Button>
        </EmptyPage>
      </div>
    );
  }

  const days = newestDays(found, { count: found.length, most });
  const clear = async (): Promise<void> => {
    await Promise.all(kept.entries.map((entry) => store.rows.history.remove(entry.id)));
  };
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <NotebookViews current="byDay" />
      <div>
        <Input
          type="search"
          className="min-h-11"
          aria-label={t('find')}
          placeholder={t('find')}
          value={search}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setSearch(event.target.value)}
        />
        <div className="mt-2 flex min-h-11 items-center gap-3">
          <Switch
            id={coverId}
            checked={cover.isOn}
            onCheckedChange={cover.turn}
            className="relative after:absolute after:-inset-3.5"
          />
          <Label htmlFor={coverId} className="py-3 font-normal">
            {t('cover')}
          </Label>
        </div>
      </div>
      <div className="-mt-6">
        <DayList
          days={days}
          others={others}
          notes={kept.notes}
          today={localDay(Date.now())}
          ui={ui}
          active={kept.active}
          covers={cover.covers}
          onReveal={cover.reveal}
        />
        {found.length === 0 && <NoMatch search={search.trim()} />}
      </div>
      {days.length < found.length && (
        <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setMost(most + STEP)}>
          {t('translate:moreDays')}
        </Button>
      )}
      <div className="mt-2">
        <p className="text-xs text-muted-foreground">{t('cap')}</p>
        <ClearPages onClear={() => attempt('clear-pages', clear)} />
      </div>
    </div>
  );
}
