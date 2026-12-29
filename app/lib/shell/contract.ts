/**
 * CONTRACT 8 of 8. Target path in the app: app/lib/shell/contract.ts
 * Owner after the fan-out: shell. Express, the service worker build step, the routes and their tests read this one file.
 *
 * Base: design/O4/DESIGN.md section 7 (the shell that was run in Chrome), the places and routes of
 * design/O1 section 2 (owner decision A), typed text in the address fragment only (O4 7.7, O6 objection 5).
 * Change after the engine round: ISOLATION_HEADER.
 */
import type { Lang } from '#app/lib/lang';

// ───────────────────────── paths ─────────────────────────

/** App screens. Each one is a client route under the _app layout, with no server loader and no server action. */
export const APP_SCREENS = [
  '/',
  '/practice',
  '/grammar',
  '/vocabulary',
  '/vocabulary/:topic',
  '/talk',
  '/practice/session',
  '/practice/shared',
  '/practice/shared/mine',
  '/practice/shared/:id',
  '/practice/course',
  '/practice/course/:unitId',
  '/practice/talk/free',
  '/practice/talk/:sceneId',
  '/practice/own/new',
  '/practice/own/:id',
  '/practice/own/:id/dialogue',
  '/practice/own/:id/:part',
  '/history',
  '/saved',
  '/notes',
  '/notes/:id',
  '/settings',
  '/settings/connect',
  '/check',
  '/offline',
] as const;

/** Old app paths. Each one is a client redirect under _app, so an old link or tab lands on a screen. */
export const APP_REDIRECTS = {
  '/translate': '/',
  '/search': '/',
  '/welcome': '/',
  '/explain': '/',
  '/explanations': '/notes',
  '/explanations/:id': '/notes',
  '/rooms': '/notes',
  '/rooms/:id': '/notes',
  '/entry/:headwordId': '/',
  '/favourites': '/saved',
  '/lists': '/saved',
  '/lists/:listId': '/saved',
  '/lists/:listId/review': '/practice',
  '/quiz': '/practice',
  '/review': '/practice',
} as const;

/** Every path that gets the shell document. Server pages (_doc), /api, /packs and /assets are not in it. */
export const APP_PATHS: readonly string[] = [...APP_SCREENS, ...Object.keys(APP_REDIRECTS)];

function segmentsOf(path: string): string[] {
  return path.split('/').filter((segment) => segment !== '');
}

/** Whether a path is one of a pattern such as `/lists/:listId`. */
export function matchesPattern({ pattern, pathname }: { pattern: string; pathname: string }): boolean {
  const wanted = segmentsOf(pattern);
  const given = segmentsOf(pathname);
  return wanted.length === given.length && wanted.every((segment, index) => segment.startsWith(':') || segment === given[index]);
}

/** True when Express and the service worker answer `pathname` with the shell document. */
export function isAppPath(pathname: string): boolean {
  return APP_PATHS.some((pattern) => matchesPattern({ pattern, pathname }));
}

/** The same rule as source text of one regular expression, for the service worker file that the build step writes. */
export function appPathPattern(): string {
  const one = (pattern: string): string =>
    segmentsOf(pattern)
      .map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replaceAll('.', String.raw`\.`)))
      .join('/');
  return `^/(?:${APP_PATHS.map(one).join('|')})/?$`;
}

// ───────────────────────── tabs ─────────────────────────

export const TABS = [
  { id: 'translate', to: '/' },
  { id: 'practice', to: '/practice' },
  { id: 'notebook', to: '/history' },
] as const;

export type TabId = (typeof TABS)[number]['id'];

/** False for a session and a talk, which are full pages (O1 section 2). */
export function hasTabBar(pathname: string): boolean {
  return pathname !== '/practice/session' && !pathname.startsWith('/practice/talk/');
}

/** Which tab is lit (O1 section 2). The Notebook tab goes to /history. */
export function tabOf(pathname: string): TabId | null {
  if (pathname === '/') return 'translate';
  if (!hasTabBar(pathname)) return null;
  const isPractice = ['/practice', '/grammar', '/vocabulary', '/talk'].some(
    (root) => pathname === root || pathname.startsWith(`${root}/`),
  );
  if (isPractice) return 'practice';
  const isNotebook = ['/history', '/saved', '/notes'].some((root) => pathname === root || pathname.startsWith(`${root}/`));
  return isNotebook ? 'notebook' : null;
}

// ───────────────────────── typed text ─────────────────────────

/**
 * Typed text lives in the address FRAGMENT: /#q=hallo&from=de&to=tr. A browser never sends the fragment.
 * No module may put typed text into `search` or `pathname`. An old /?q= address is rewritten on the client
 * before the router starts. The analytics script is not loaded in the shell document at all.
 */
export interface TranslateQuery {
  q: string;
  from: Lang | 'detect';
  to: Lang | null;
}

export function writeFragment(query: TranslateQuery): string {
  const params = new URLSearchParams({ q: query.q, from: query.from });
  if (query.to !== null) params.set('to', query.to);
  return `#${params.toString()}`;
}

/** The raw values of a fragment. The translate screen validates the languages. */
export interface RawFragment {
  q: string;
  from: string | null;
  to: string | null;
}

export function readFragment(hash: string): RawFragment {
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  return { q: params.get('q') ?? '', from: params.get('from'), to: params.get('to') };
}

// ───────────────────────── boot ─────────────────────────

/**
 * localStorage keys. The first three exist today and keep their names, so nobody loses a setting. The start page is always "/": no key redirects it.
 * The signed-in hint is not here: app/lib/auth/signed-in-hint.ts owns its key, and a test keeps it the only file that names it.
 */
export const STORAGE_KEYS = {
  theme: 'theme',
  uiLanguage: 'translate-language',
  persistAsked: 'kenning.persist-storage-asked',
  /** Epoch ms of the last Erase. From then on the old database is never copied, and it is deleted when it appears again. */
  erasedAt: 'kenning-erased-at',
  /** Which database belongs to which account, and which one is open (app/lib/store/databases.ts). */
  databases: 'kenning-databases',
  /** Set while the cookie of a signed-out reader waits for the network to be taken back (app/lib/sync/client/owed-sign-out.ts). */
  signOutOwed: 'kenning-sign-out-owed',
  /** Set while the reader has not closed the notice that their account was deleted (app/lib/sync/client/gone-account.ts). */
  accountGone: 'kenning-account-gone',
  /** What the server last said about the clock of this device (app/lib/store/clock.ts). */
  clock: 'kenning-clock',
  /** Which packs and models are on this device. The packs module owns the value (app/lib/packs/ledger.ts). */
  packs: 'kenning.packs',
} as const;

// ───────────────────────── server ─────────────────────────

/** GET /api/me, no-store. A network error means "unknown", never "signed out". */
export interface MeAnswer {
  user: { id: number; email: string; isAdmin: boolean } | null;
  /**
   * The account that the cookie names and that does not exist any more. Absent for every other reason to be
   * signed out. The device then lets go of the words of that account and keeps them.
   */
  goneUserId?: number;
  build: string;
  /** Whether anybody can make an account now. The app is a static file, so it can learn it only here. */
  signUp: SignUpMode;
}

/**
 * On EVERY response of the app: documents, scripts, worker files, and what the service worker answers from its cache.
 * It gives the pages the threads that the model needs on a laptop without WebGPU (L3-9, design/O5/DESIGN.md section 13).
 * The analytics script and popups keep working with it. Firefox and Safari ignore it. Do not add COOP or COEP.
 */
export const ISOLATION_HEADER = {
  name: 'Document-Isolation-Policy',
  value: 'isolate-and-credentialless',
} as const;

export const API_PATHS = {
  me: '/api/me',
  build: '/api/build',
  /** Confirms that the files of the pack manifest exist with the right size. Not wired to the restart rule. */
  ready: '/api/ready',
} as const;

/**
 * An old tab asks the new server for route data of an app path. Express answers 204 with these headers,
 * and React Router loads the page as a new document (design/O4/DESIGN.md section 7.7).
 */
export const RELOAD_HINT_HEADERS = {
  redirect: 'X-Remix-Redirect',
  status: 'X-Remix-Status',
  reloadDocument: 'X-Remix-Reload-Document',
} as const;

/** SIGN_UP in the environment (ruling L2-17). 'invite': the page says sign-up is closed, `pnpm cli invite` makes a link. */
export type SignUpMode = 'open' | 'invite';

// ───────────────────────── copy ─────────────────────────

/**
 * Locale namespaces, with the names of design/O1/copy.en.json. O1's `nav` and `common` keys go into the
 * existing common.json, which only the lead edits. Each other namespace has one owner (SLICES.md).
 */
export const NAMESPACES = ['common', 'legal', 'translate', 'word', 'states', 'practice', 'session', 'course', 'talk', 'explain', 'notebook', 'settings', 'check', 'own', 'shared', 'ai', 'tutor'] as const;
export type Namespace = (typeof NAMESPACES)[number];
