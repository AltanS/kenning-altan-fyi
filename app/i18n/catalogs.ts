/**
 * catalogs.ts, the one table of translation catalogs.
 *
 * TWO READERS, ONE TABLE. `i18n.ts` feeds i18next from it and `meta-title.ts`
 * looks titles up in it. Each used to hold its own imports and its own list of
 * names, and a namespace registered in only one of them rendered a raw dotted
 * key into the document head with nothing to catch it.
 *
 * THIS FILE IS FOR THE SERVER AND THE TESTS. It holds both languages, because a
 * server renders for everybody. In the browser build `vite.config.ts` puts
 * `catalogs.browser.ts` in its place, which starts empty and is filled with one
 * language before the first render (`load-language.ts`).
 *
 * `tests/unit/i18n-locales.test.ts` checks that every file on disk is
 * registered here, under its own name and its own language.
 *
 * Each namespace belongs to one screen or one group of screens, so a rewrite of
 * one screen's copy cannot reach another's. `common` is the copy every screen
 * shares. A component asks for its own by name, as `useTranslation('session')`.
 */
import type { LanguageCode } from './language-prefs';
import type { Catalog, Namespace } from './namespaces';
import deApp from './bundles/de.app';
import deDocument from './bundles/de.document';
import enApp from './bundles/en.app';
import enDocument from './bundles/en.document';

export { DEFAULT_NAMESPACE, NAMESPACES, type Catalog, type Namespace } from './namespaces';

/** Every shipped catalog, by language and then by namespace. */
export const CATALOGS = {
  en: { ...enApp, ...enDocument },
  de: { ...deApp, ...deDocument },
} satisfies Record<LanguageCode, Record<Namespace, Catalog>>;
