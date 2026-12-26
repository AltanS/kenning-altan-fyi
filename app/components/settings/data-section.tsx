import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { useLive, useStore } from '#app/lib/store/use-live';
import { DataFileButtons, type DeviceFiles } from './data-files';
import { EraseButton } from './erase-button';
import { RefusedRows } from './only-here';
import { SettingsSection } from './row';

function leaveErasedPage(): void {
  globalThis.location.assign('/');
}

export function DataSection({ files, onErased = leaveErasedPage }: { files: DeviceFiles | null; onErased?: () => void }) {
  const { t } = useTranslation('settings');
  const store = useStore();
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
      <p className="mt-2 min-h-5 text-sm tabular-nums">{counts !== null && t('dataCounts', counts)}</p>
      {refused !== null && <RefusedRows refused={refused} />}
      <p className="mt-1 text-sm text-muted-foreground">{t('privacy')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <DataFileButtons files={files} />
        <EraseButton onErased={onErased} />
      </div>
    </SettingsSection>
  );
}
