import { useCallback } from 'react';

import { EntryNote } from '#app/components/page/entry-note';
import { noteOnLookup } from '#app/lib/page/entry-notes';
import { useLive, useStore } from '#app/lib/store/use-live';

/** The reader's own line under the answer it belongs to. A lookup without one shows nothing here. */
export function StandingNote({ entryId }: { entryId: string }) {
  const store = useStore();
  const hasNote = useLive(
    useCallback(async () => (await noteOnLookup(store, entryId)) !== null, [store, entryId]),
    false,
  );
  if (!hasNote) return null;
  return (
    <div className="mt-4 border-t pt-2">
      <EntryNote entryId={entryId} />
    </div>
  );
}
