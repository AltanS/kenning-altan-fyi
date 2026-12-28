import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useEffectiveUserId, useReaderState, type ReaderState } from '#app/hooks/use-effective-user-id';
import { addUp, useLeftOver } from '#app/hooks/use-left-over';
import { useDeviceAccount } from '#app/hooks/use-signed-in-hint';
import type { Store } from '#app/lib/store/ports';
import { countNotes, isCourse } from '#app/lib/store/reader-counts';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { ClosedWords } from '#app/lib/sync/client/closed-words';
import type { LeftOverWords } from '#app/lib/sync/client/left-over-words';
import { ClosedWordsRow } from './closed-words';
import { DataFileButtons, type DeviceFiles } from './data-files';
import { EraseButton } from './erase-button';
import { LeftOverRow } from './left-over-words';
import { RefusedRows } from './only-here';
import { SettingsGroup, SettingsSection } from './row';
import { SignedOutWords } from './signed-out-words';

function leaveErasedPage(): void {
  globalThis.location.assign('/');
}

export interface DeviceCountsProps {
  lookups: number;
  saved: number;
  notes: number;
  /** Own courses. Not counted when there is none, because most readers never make one. */
  courses: number;
  answers: number;
}

/** Each number is a part of its own, because each one decides between "word" and "words". */
export function DeviceCounts({ lookups, saved, notes, courses, answers }: DeviceCountsProps) {
  const { t } = useTranslation('settings');
  const ofCourses = courses === 0 ? [] : [t('countCourses', { count: courses })];
  return [
    t('countLookups', { count: lookups }),
    t('countSaved', { count: saved }),
    t('countNotes', { count: notes }),
    ...ofCourses,
    t('countAnswers', { count: answers }),
  ].join(', ');
}

/** What the store of this page holds. */
export async function countHere(store: Store): Promise<{ counts: DeviceCountsProps; isEmpty: boolean }> {
  const [history, favorites, listItems, documents, notes, events, lists] = await Promise.all([
    store.rows.history.list(),
    store.rows.favorites.list(),
    store.rows.listItems.list(),
    store.rows.documents.list(),
    store.rows.notes.list(),
    store.reviews.since(0),
    store.rows.lists.list(),
  ]);
  const saved = new Set([...favorites, ...listItems].map((row) => [row.from, row.to, row.lemma].join('\u0000')));
  const courses = documents.filter((row) => isCourse(row)).length;
  const counts = {
    lookups: history.length,
    saved: saved.size,
    notes: countNotes([
      ...documents.map((row) => ({ collection: 'documents', row }) as const),
      ...notes.map((row) => ({ collection: 'notes', row }) as const),
      ...listItems.map((row) => ({ collection: 'listItems', row }) as const),
    ]) - courses,
    courses,
    answers: events.filter((event) => event.kind === 'answer').length,
  };
  return { counts, isEmpty: [history, saved, documents, notes, events, lists].every((rows) => [...rows].length === 0) };
}

const WHERE = { 'signed-in': 'privacySignedIn', 'signed-out': 'privacySignedOut', guest: 'privacy' } as const satisfies Record<ReaderState, string>;

/** Where the words of the reader go. */
export function WhereWordsGo({ reader }: { reader: ReaderState }) {
  const { t } = useTranslation('settings');
  return <p className="mt-1 text-sm text-muted-foreground">{t(WHERE[reader])}</p>;
}

export interface DataSectionProps {
  files: DeviceFiles | null;
  leftOver?: LeftOverWords | null;
  closed?: ClosedWords | null;
  onErased?: () => void;
}

export function DataSection({ files, leftOver = null, closed = null, onErased = leaveErasedPage }: DataSectionProps) {
  const { t } = useTranslation('settings');
  const store = useStore();
  const userId = useEffectiveUserId();
  const reader = useReaderState();
  const deviceUserId = useDeviceAccount()?.userId ?? null;
  const found = useLeftOver(leftOver);
  const here = useLive(
    useCallback(() => countHere(store), [store]),
    null,
  );
  const refused = useLive(
    useCallback(() => store.device.refusedCount(), [store]),
    null,
  );

  return (
    <SettingsSection id="data" title={t('data')}>
      <SettingsGroup>
        <div className="py-4">
          <p className="min-h-5 text-sm tabular-nums">{here !== null && <DeviceCounts {...here.counts} />}</p>
          {refused !== null && <RefusedRows refused={refused} />}
          <WhereWordsGo reader={reader} />
        </div>
        {here?.isEmpty === false && reader === 'signed-out' && deviceUserId !== null && <SignedOutWords userId={deviceUserId} onDeleted={onErased} />}
        {leftOver !== null && found.length > 0 && <LeftOverRow found={found} words={leftOver} userId={userId} />}
        {closed !== null && <ClosedWordsRow words={closed} isAnother={reader === 'signed-out'} />}
        <div className="flex flex-wrap gap-2 py-4">
          <DataFileButtons files={files} />
        </div>
        <div className="py-2">
          <EraseButton onErased={onErased} leftOver={addUp(found.filter(({ isOpen }) => !isOpen))} />
        </div>
      </SettingsGroup>
    </SettingsSection>
  );
}
