/**
 * Two answers that Express gives before React Router sees a request: the reload
 * hint for a tab of an older build, and the address without its last slash.
 *
 * WHY A HINT. After a deploy, a tab that is still open runs the old build. Its
 * next tap asks for route data, `/lists.data?_routes=root`, and the new server
 * has no such data: the screens hold their own. Without an answer that tab shows
 * an error page. A 204 with three headers makes React Router load the same
 * address as a new document, and that document is the new build.
 *
 * TWO REQUESTS GET IT. Route data of an app path, because no app screen has
 * server data. And route data for `root` on any page, because the root route of
 * this build has no loader, so only an older build can ask for it.
 *
 * A FORM OF AN OLD TAB GETS IT TOO. The old Settings screen posted to the server,
 * and no app path has an action any more. The hint shows the reader today's
 * screen instead of an error page. The form has to be sent again there.
 *
 * PURE. `request-rules.server.ts` writes the headers.
 */
import { isAppPath } from './contract';

/** Single fetch writes the route ids it wants into this parameter. */
const ROUTES_PARAMETER = '_routes';

/** What React Router sends for route data: a GET for a loader, a POST for an action. */
const ROUTE_DATA_METHODS: ReadonlySet<string> = new Set(['GET', 'POST']);

/** The route id that only an older build asks for. */
const OLD_ROOT = 'root';

const DATA_SUFFIX = '.data';

/** Single fetch cannot append a suffix to a path that ends in a slash, so it asks for one of these. */
const SLASH_FORMS = ['/_.data', '/_root.data'];

/**
 * One slash at the start, never two. A browser reads `//host` and `/\host` as
 * another server, so a redirect to such a path would leave this site.
 */
function withOneLeadingSlash(path: string): string {
  return `/${path.replace(/^[\\/]+/, '')}`;
}

/** The page a route data path belongs to, or `null` for any other path. */
function pageOfDataPath(path: string): string | null {
  if (!path.endsWith(DATA_SUFFIX)) return null;
  const slashForm = SLASH_FORMS.find((form) => path.endsWith(form));
  if (slashForm !== undefined) return withOneLeadingSlash(path.slice(0, -slashForm.length));
  return withOneLeadingSlash(path.slice(0, -DATA_SUFFIX.length));
}

/** One request, as Express hands it over: `search` with its question mark, or empty. */
export interface RequestAddress {
  method: string;
  path: string;
  search: string;
}

/**
 * Where a tab has to go instead of getting route data.
 *
 * @returns The page's path with its own query, or `null` when the request is not one that gets the hint.
 */
export function reloadTarget({ method, path, search }: RequestAddress): string | null {
  if (!ROUTE_DATA_METHODS.has(method)) return null;
  const page = pageOfDataPath(path);
  if (page === null) return null;

  const query = new URLSearchParams(search);
  const isFromOldBuild = (query.get(ROUTES_PARAMETER) ?? '').split(',').includes(OLD_ROOT);
  if (!isFromOldBuild && !isAppPath(page)) return null;

  query.delete(ROUTES_PARAMETER);
  return query.size === 0 ? page : `${page}?${query.toString()}`;
}

/**
 * The same address without its last slash, or `null` when it is fine as it is.
 *
 * Two addresses for one page would be two entries in a history and in a search
 * index. The query is kept.
 */
export function addressWithoutTrailingSlash({ method, path, search }: RequestAddress): string | null {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (!path.endsWith('/')) return null;
  const page = withOneLeadingSlash(path.replace(/\/+$/, ''));
  if (page === path) return null;
  return `${page}${search}`;
}
