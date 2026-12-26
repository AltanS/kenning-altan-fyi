/**
 * Old translate addresses, `/?q=Haus&from=de&to=en`, in the form of today.
 *
 * Typed text used to travel in the query, and bookmarks, shared links and the
 * history of a browser still hold such addresses. The query is sent to the
 * server with every request, the fragment never is. So the text moves there
 * before anything else runs, and a reload or a shared link is private from then on.
 */
import { isLang, type Lang } from '#app/lib/lang';
import { APP_REDIRECTS, isAppPath, matchesPattern, writeFragment } from './contract';

/** The screen that took over an old app path, or `null` when the path was never one. */
export function redirectTarget(pathname: string): string | null {
  const match = Object.entries(APP_REDIRECTS).find(([pattern]) => matchesPattern({ pattern, pathname }));
  return match?.[1] ?? null;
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
