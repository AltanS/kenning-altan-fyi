/**
 * Old addresses in the form of today: where an old screen went, and the old
 * translate address `/?q=Haus&from=de&to=en`.
 *
 * Typed text used to travel in the query, and bookmarks, shared links and the
 * history of a browser still hold such addresses. The query is sent to the
 * server with every request, the fragment never is. So the text moves there
 * before anything else runs, and a reload or a shared link is private from then on.
 */
import { matchPath } from 'react-router';

import { listAddress } from '#app/components/notebook/list-address';
import { isLang, type Lang } from '#app/lib/lang';
import { APP_REDIRECTS, isAppPath, matchesPattern, writeFragment } from './contract';

/** The screen that took over an old app path, or `null` when the path was never one. */
export function redirectTarget(pathname: string): string | null {
  const match = Object.entries(APP_REDIRECTS).find(([pattern]) => matchesPattern({ pattern, pathname }));
  return match?.[1] ?? null;
}

/**
 * The full address to open instead of an old one.
 *
 * A link to one list opens the notebook with that list chosen. Everywhere else the
 * fragment comes along, because it may hold typed text for the translate screen.
 */
export function addressToday({ pathname, hash }: { pathname: string; hash: string }): string {
  const listId = matchPath('/lists/:listId', pathname)?.params.listId;
  if (listId !== undefined) return listAddress(listId);
  return `${redirectTarget(pathname) ?? '/'}${hash}`;
}

/** The screens that read `q`: the translate screen, and every old path that leads to it. */
const TRANSLATE_PATHS = new Set([
  '/',
  ...Object.entries(APP_REDIRECTS)
    .filter(([, target]) => target === '/')
    .map(([path]) => path),
]);

function toSource(value: string | null): Lang | 'detect' {
  return value !== null && isLang(value) ? value : 'detect';
}

function toTarget(value: string | null): Lang | null {
  return value !== null && isLang(value) ? value : null;
}

/**
 * The address to show instead, or `null` when this one holds no typed text.
 *
 * Only `q`, `from` and `to` have a meaning on the new screen, so nothing else is kept.
 */
export function addressWithFragment({ pathname, search }: { pathname: string; search: string }): string | null {
  if (!TRANSLATE_PATHS.has(pathname) || !isAppPath(pathname)) return null;
  const query = new URLSearchParams(search);
  const q = query.get('q');
  if (q === null) return null;
  return `/${writeFragment({ q, from: toSource(query.get('from')), to: toTarget(query.get('to')) })}`;
}
