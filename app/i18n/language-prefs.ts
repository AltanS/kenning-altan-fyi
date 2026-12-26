/**
 * language-prefs.ts, the UI-locale preference, stored entirely on the device.
 *
 * Ported from openplate, which shares this product's shape: the language is a
 * per-device preference, like the theme, so there is no server persistence.
 * No `users.settings.language` column, no `/api/language` resource route.
 *
 * THE APP DECIDES IN THE BROWSER. Its document is one static file, so the head
 * script (`app/lib/shell/head-script.ts`) picks the language before the first
 * paint, from the cookie, then `localStorage`, then what the browser asks for.
 *
 * THE COOKIE IS FOR THE SERVER. Server pages and mails need the language while
 * the first byte is written, and the cookie is the only copy a server can read.
 * It is written by the client, never by a server action. `localStorage` is the
 * durable mirror, it survives cookie eviction, and `selectLanguage` writes both
 * so the two cannot drift.
 *
 * NOT httpOnly: the picker and the head script read and write it.
 *
 * Client- and server-safe: plain TS, no server-only imports, no `document`
 * access at module scope. The client helpers guard `document`/`localStorage`
 * themselves, so this file is import-safe under SSR.
 */

export const LANGUAGE_COOKIE = 'translate-language';

/** The same name as the cookie: one preference, two copies. */
export const LANGUAGE_STORAGE_KEY = 'translate-language';

/** The languages the app ships translations for. `en` is the fallback for every missing key. */
export const SUPPORTED_LANGUAGES = ['en', 'de'] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * What a cookie, a loader payload or a function argument that did not parse
 * resolves to. `en` is the reference bundle, so it is also the one safe answer
 * when the real answer is unknown. There is no operator-configurable instance
 * default in this app, so this constant is the only fallback there is.
 */
export const DEFAULT_LANGUAGE = 'en' satisfies LanguageCode;

/** Native display names, a language is always named in its own language, never translated. */
export const LANGUAGE_LABELS = {
  en: 'English',
  de: 'Deutsch',
} satisfies Record<LanguageCode, string>;

/**
 * What a language value can be BEFORE it is validated: a cookie or
 * localStorage string, `null`/`undefined` when the store has nothing, or any
 * other JSON scalar a tampered or stale store can hand back. Deliberately a
 * closed set of scalars rather than `unknown`, because every source is JSON-ish.
 */
export type UnvalidatedLanguage = string | number | boolean | null | undefined;

const SUPPORTED_LANGUAGE_SET: ReadonlySet<UnvalidatedLanguage> = new Set<UnvalidatedLanguage>(SUPPORTED_LANGUAGES);

export function isLanguageCode(value: UnvalidatedLanguage): value is LanguageCode {
  return SUPPORTED_LANGUAGE_SET.has(value);
}

/** The value when it names a shipped language, otherwise the default. */
export function toLanguageCode(value: UnvalidatedLanguage): LanguageCode {
  return isLanguageCode(value) ? value : DEFAULT_LANGUAGE;
}

/** 1 year, a durable per-device preference, like the theme. */
const MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

function readCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/**
 * SERVER: parse the locale cookie out of a request's raw `Cookie` header.
 * Returns `null` when absent or not a supported code (tampered, or stale from
 * a removed locale), never throws, so the caller can fall back to the default.
 */
export function parseLanguageCookie(cookieHeader: string | null): LanguageCode | null {
  const raw = readCookieFromHeader(cookieHeader, LANGUAGE_COOKIE);
  return isLanguageCode(raw) ? raw : null;
}

/**
 * SERVER: the visitor's own choice, or English. For the old screens that read
 * the cookie only. A whole document uses {@link resolveDocumentLanguage}.
 *
 * @param cookieHeader - the request's raw `Cookie` header, or `null`.
 */
export function resolveRequestLanguage(cookieHeader: string | null): LanguageCode {
  return parseLanguageCookie(cookieHeader) ?? DEFAULT_LANGUAGE;
}

/** One entry of an `Accept-Language` header: `de-AT;q=0.8`. */
interface LanguageRange {
  primary: string;
  weight: number;
}

/** No weight means 1, an unreadable one means 0. */
function parseLanguageRange(entry: string): LanguageRange {
  const [tag = '', ...parameters] = entry.trim().toLowerCase().split(';');
  const quality = parameters.map((parameter) => parameter.trim()).find((parameter) => parameter.startsWith('q='));
  const weight = quality === undefined ? 1 : Number(quality.slice(2));
  return { primary: tag.split('-')[0] ?? '', weight: Number.isNaN(weight) ? 0 : weight };
}

/**
 * The shipped language a browser likes best, by PRIMARY SUBTAG, so `de-AT` and
 * `de-CH` both resolve to `de`. `null` when it asks for nothing we ship.
 *
 * @param acceptLanguage - the request's raw `Accept-Language` header, or `null`.
 */
export function languageFromAcceptHeader(acceptLanguage: string | null): LanguageCode | null {
  const ranges = (acceptLanguage ?? '')
    .split(',')
    .map(parseLanguageRange)
    .filter(({ weight }) => weight > 0)
    .toSorted((a, b) => b.weight - a.weight);
  for (const { primary } of ranges) {
    if (isLanguageCode(primary)) return primary;
  }
  return null;
}

/**
 * SERVER: the language to write a whole page or a mail in.
 *
 * The visitor's own choice, then what the browser asks for, then English. A
 * first visit to a server page is therefore right at once, and the head script
 * writes the same answer into the cookie.
 *
 * @param headers - the headers of the request.
 */
export function resolveDocumentLanguage(headers: Headers): LanguageCode {
  return (
    parseLanguageCookie(headers.get('cookie')) ??
    languageFromAcceptHeader(headers.get('accept-language')) ??
    DEFAULT_LANGUAGE
  );
}

/** CLIENT: read the locale cookie from `document.cookie`. SSR-safe (returns `null`). */
export function readLanguageCookie(): LanguageCode | null {
  if (globalThis.document === undefined) return null;
  return parseLanguageCookie(document.cookie);
}

/** CLIENT: write the locale cookie (1 year, `path=/`, `SameSite=Lax`). No-op on the server. */
export function writeLanguageCookie(code: LanguageCode): void {
  if (globalThis.document === undefined) return;
  document.cookie = `${LANGUAGE_COOKIE}=${code}; path=/; max-age=${MAX_AGE_SECONDS}; SameSite=Lax`;
}

/** CLIENT: read the durable localStorage mirror. Guards both SSR and a throwing or blocked storage. */
export function readStoredLanguage(): LanguageCode | null {
  if (globalThis.localStorage === undefined) return null;
  try {
    const raw = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguageCode(raw) ? raw : null;
  } catch {
    return null;
  }
}

/** CLIENT: write the durable localStorage mirror. Never throws (private mode, quota). */
export function writeStoredLanguage(code: LanguageCode): void {
  if (globalThis.localStorage === undefined) return;
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, code);
  } catch {
    /* storage blocked, the cookie still carries the preference */
  }
}

/**
 * The full "user picked a language" effect, as a pure-ish function so the
 * order (persist BEFORE reload) is pinned by a unit test rather than by
 * watching a page blink.
 *
 * A change forces a FULL DOCUMENT RELOAD rather than a live
 * `i18n.changeLanguage()`: a page holds the copy of one language only, and a
 * server page has to be written again. So no page is ever half translated. The
 * reload is cheap, everything the app needs is already on the device.
 */
export function applyLanguageChange(
  code: LanguageCode,
  effects: {
    writeCookie: (code: LanguageCode) => void;
    writeStorage: (code: LanguageCode) => void;
    reload: () => void;
  },
): void {
  effects.writeCookie(code);
  effects.writeStorage(code);
  effects.reload();
}

/** Browser-wired convenience over `applyLanguageChange`. No-op on the server. */
export function selectLanguage(code: LanguageCode): void {
  if (globalThis.document === undefined) return;
  applyLanguageChange(code, {
    writeCookie: writeLanguageCookie,
    writeStorage: writeStoredLanguage,
    reload: () => window.location.reload(),
  });
}
