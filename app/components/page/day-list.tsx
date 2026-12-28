import { useTranslation } from 'react-i18next';

import { EntryRow } from '#app/components/page/entry-row';
import type { Lang } from '#app/lib/lang';
import { dayName, dayText, type PageDay } from '#app/lib/page/days';
import type { EntryRow as Entry } from '#app/lib/store/ports';

export interface DayListProps {
  days: readonly PageDay<Entry>[];
  /** For each entry, the newest other day of the same lookup. */
  others: ReadonlyMap<string, string>;
  /** The reader's own line on each entry that has one. */
  notes: ReadonlyMap<string, string>;
  today: string;
  ui: Lang;
  active: Lang | null;
  covers?: (id: string) => boolean;
  onReveal?: (id: string) => void;
}

/** The written page: a day, then its lookups as cards. */
export function DayList({ days, others, notes, today, ui, active, covers, onReveal }: DayListProps) {
  const { t, i18n } = useTranslation('translate');
  return days.map(({ day, entries }) => {
    const name = dayName(day, today);
    const date = dayText(day, { today, language: i18n.language });
    return (
      <section key={day} className="mt-7">
        <h2 className="flex flex-wrap items-baseline gap-x-2.5 pb-2 text-sm font-semibold">
          {name === null ? date : t(name)}
          {name !== null && <span className="text-xs font-normal text-muted-foreground">{date}</span>}
        </h2>
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          {entries.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              note={notes.get(entry.id) ?? null}
              otherDay={others.get(entry.id) ?? null}
              today={today}
              ui={ui}
              active={active}
              isCovered={covers?.(entry.id) ?? false}
              onReveal={() => onReveal?.(entry.id)}
            />
          ))}
        </div>
      </section>
    );
  });
}
