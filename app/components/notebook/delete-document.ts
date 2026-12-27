import type { DocumentRow, Store, Stored } from '#app/lib/store/ports';
import type { Undo } from './saved-actions';
import { stripStamp } from './strip-stamp';

/** The way back writes the row that the reader saw, over whatever stands there by then. */
export async function deleteDocument({ store, doc }: { store: Pick<Store, 'rows'>; doc: Stored<DocumentRow> }): Promise<Undo> {
  await store.rows.documents.remove(doc.id, { over: doc });
  return async () => {
    await store.rows.documents.put(stripStamp(doc), { over: doc });
  };
}
