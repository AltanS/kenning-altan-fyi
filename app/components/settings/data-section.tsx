import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { ExportDataButton } from '#app/components/account/export-data-button';
import { useLive, useStore } from '#app/lib/store/use-live';
import { EraseButton } from './erase-button';
import { SettingsSection } from './row';

function leaveErasedPage(): void {
  globalThis.location.assign('/');
}

export function DataSection({ onErased = leaveErasedPage }: { onErased?: () => void }) {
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

  return (
    <SettingsSection id="data" title={t('data')}>
      <p className="mt-2 min-h-5 text-sm tabular-nums">{counts !== null && t('dataCounts', counts)}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t('privacy')}</p>
      {/* Export is the store hand's control. Import has none yet. */}
      <div className="mt-4">
        <ExportDataButton />
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <EraseButton onErased={onErased} />
      </div>
    </SettingsSection>
  );
}
