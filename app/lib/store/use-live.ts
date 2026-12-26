/**
 * The store in React. HOW TO USE IT:
 *
 *   const store = useStore();
 *   const due = useLive(useCallback(() => store.cards.countDue(day), [store, day]), 0);
 *   const lists = useLive(useCallback(() => store.rows.lists.list(), [store]), null); // null while it loads
 *   const rename = (list: ListRow) => store.rows.lists.put({ ...list, name });         // no reload, the query runs again
 *
 * 1. The query awaits store calls and nothing else. A `fetch` in it hides the rows it reads after that.
 * 2. `initial` shows on the server, in the prerendered page and until the first answer. Pass `null` when
 *    "still loading" must not look like "empty".
 * 3. `useCallback` lets the linter check what the query uses. A bare arrow works too, but it reads the store
 *    again on every render.
 * 4. When the query changes, the old answer stays until the new one is there. Give the component a `key`
 *    when the old rows must not show under a new heading.
 * 5. A query that fails keeps the last answer and is reported. A write that fails rejects: handle it.
 * 6. Call the store in an effect or an event handler, never while rendering and never in a server loader.
 *
 * IN A TEST, OR ON A PAGE THAT SHOWS ONE COMPONENT:
 *
 *   const store = createMemoryStore({ fold }); // fold only when the component reads cards
 *   await store.rows.lists.put({ id: 'a', name: 'Kurs', languagePair: 'de-tr' });
 *   <StoreProvider value={store}><ListsScreen /></StoreProvider>
 */
import { createContext, useContext, useEffect, useState } from 'react';

import { reportError } from '#app/lib/report-error';
import type { Store } from './ports';
import { isSameValue } from './same-value';

const StoreContext = createContext<Store | null>(null);

export const StoreProvider = StoreContext.Provider;

export function useStore(): Store {
  const store = useContext(StoreContext);
  if (store === null) throw new Error('useStore needs a <StoreProvider> above it.');
  return store;
}

/** Runs the query now, and again whenever a row it read changes, in this tab or another one. */
export function useLive<T>(query: () => Promise<T>, initial: T): T {
  const { live } = useStore();
  const [answer, setAnswer] = useState(initial);

  useEffect(
    () =>
      live.watch(
        query,
        // The old object stays when the new answer reads the same. Without this, a bare arrow that returns
        // a list would render, watch again, get a new array and render again, without an end.
        (next) => setAnswer((shown) => (isSameValue(shown, next) ? shown : next)),
        (cause) => reportError(cause, { operation: 'live-query' }),
      ),
    [live, query],
  );

  return answer;
}
