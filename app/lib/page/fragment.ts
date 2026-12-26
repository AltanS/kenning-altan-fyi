/** The address of the translate screen. Typed text stands in the fragment only, which a browser never sends. */
import { isLang } from '#app/lib/lang';
import { withTo, type Pair } from '#app/lib/page/pair';
import { readFragment, writeFragment } from '#app/lib/shell/contract';
import type { EntryRow } from '#app/lib/store/ports';

export interface Address {
  text: string;
  pair: Pair;
}

/** What an address asks for, null when it holds no text. A language it does not name, or names wrong, is the current one. */
export function readAddress(hash: string, current: Pair): Address | null {
  const { q, from, to } = readFragment(hash);
  const text = q.trim();
  if (text === '') return null;
  const target = to !== null && isLang(to) ? to : current.to;
  if (from === null || (from !== 'detect' && !isLang(from))) return { text, pair: withTo(current, target) };
  return { text, pair: withTo({ from, to: current.to }, target) };
}

export function hashOf({ text, pair }: Address): string {
  return writeFragment({ q: text, from: pair.from, to: pair.to });
}

/** The way back to a lookup of the page. */
export function entryAddress({ query, from, to }: Pick<EntryRow, 'query' | 'from' | 'to'>): string {
  return `/${hashOf({ text: query, pair: { from, to } })}`;
}
