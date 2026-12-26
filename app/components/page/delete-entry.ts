import type { Undo } from '#app/components/notebook/saved-actions';
import { stripStamp } from '#app/components/notebook/strip-stamp';
import { notesOnEntry } from '#app/lib/page/entry-notes';
import type { Store } from '#app/lib/store/ports';

/** Takes one lookup off the page, with the note on it. What came into practice from it stays there. */
export async function deleteEntry(store: Store, entryId: string): Promise<Undo> {
  const [entry, notes] = await Promise.all([store.rows.history.get(entryId), notesOnEntry(store, entryId)]);
  if (entry === null) return async () => undefined;
  await Promise.all(notes.map((note) => store.rows.notes.remove(note.id, { over: note })));
  await store.rows.history.remove(entryId);
  return async () => {
    await store.rows.history.put(stripStamp(entry));
    await Promise.all(notes.map((note) => store.rows.notes.put(stripStamp(note), { over: note })));
  };
}
