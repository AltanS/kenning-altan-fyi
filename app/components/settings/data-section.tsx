import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { countWords, useLeftOver } from '#app/hooks/use-left-over';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import { useLive, useStore } from '#app/lib/store/use-live';
import type { ClosedWords } from '#app/lib/sync/client/closed-words';
import type { LeftOverWords } from '#app/lib/sync/client/left-over-words';
import { ClosedWordsRow } from './closed-words';
import { DataFileButtons, type DeviceFiles } from './data-files';
import { EraseButton } from './erase-button';
import { LeftOverRow } from './left-over-words';
import { RefusedRows } from './only-here';
import { SettingsSection } from './row';

function leaveErasedPage(): void {
  globalThis.location.assign('/');
}

export interface DeviceCountsProps {
  lookups: number;
  saved: number;
  notes: number;
  answers: number;
}

/** Each number is a part of its own, because each one decides between "word" and "words". */
export function DeviceCounts({ lookups, saved, notes, answers }: DeviceCountsProps) {
  const { t } = useTranslation('settings');
  return [t('countLookups', { count: lookups }), t('countSaved', { count: saved }), t('countNotes', { count: notes }), t('countAnswers', { count: answers })].join(', ');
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
  const userId = useSignedInHint()?.userId ?? null;
  const found = useLeftOver(leftOver);
  const counts = useLive(
    useCallback(async () => {
      const [history, favorites, listItems, documents, notes, events] = await Promise.all([
        store.rows.history.list(),
        store.rows.favorites.list(),
        store.rows.listItems.list(),
        store.rows.documents.list(),
        store.rows.notes.list(),
        store.reviews.since(0),
      ]);
      const saved = new Set([...favorites, ...listItems].map((row) => [row.from, row.to, row.lemma].join('\u0000')));
      return {
        lookups: history.length,
        saved: saved.size,
        notes: documents.length + notes.length,
        answers: events.filter((event) => event.kind === 'answer').length,
      };
    }, [store]),
    null,
  );
  const refused = useLive(
    useCallback(() => store.device.refusedCount(), [store]),
    null,
  );

  return (
    <SettingsSection id="data" title={t('data')}>
      <p className="mt-2 min-h-5 text-sm tabular-nums">{counts !== null && <DeviceCounts {...counts} />}</p>
      {refused !== null && <RefusedRows refused={refused} />}
      <p className="mt-1 text-sm text-muted-foreground">{t('privacy')}</p>
      {leftOver !== null && found.length > 0 && <LeftOverRow found={found} words={leftOver} userId={userId} />}
      {closed !== null && <ClosedWordsRow words={closed} />}
      <div className="mt-4 flex flex-wrap gap-2">
        <DataFileButtons files={files} />
        <EraseButton onErased={onErased} leftOver={countWords(found.filter(({ isOpen }) => !isOpen))} />
      </div>
    </SettingsSection>
  );
}
