/**
 * What the browser build has instead of `catalogs.ts`: the same table, empty.
 *
 * A reader uses one language. With both in the bundle every visit downloaded
 * the other one too, and the legal texts of both. `load-language.ts` puts one
 * language in before the first render, so no screen ever sees an empty table.
 *
 * `vite.config.ts` makes the exchange, for the client build only. Import
 * `./catalogs`, never this file: only `load-language.ts` needs the function.
 */
import type { LanguageCode } from './language-prefs';
import type { LanguageCatalogs } from './namespaces';

export { DEFAULT_NAMESPACE, NAMESPACES, type Catalog, type Namespace } from './namespaces';

/** Written out, so a new namespace does not compile until it stands here too. */
function emptyCatalogs(): LanguageCatalogs {
  return {
    common: {},
    translate: {},
    word: {},
    states: {},
    practice: {},
    session: {},
    course: {},
    talk: {},
    explain: {},
    notebook: {},
    settings: {},
    check: {},
    own: {},
    shared: {},
    ai: {},
    tutor: {},
    legal: {},
    welcome: {},
  };
}

/** Filled at the start of the page. A language that was not loaded stays empty. */
export const CATALOGS = {
  en: emptyCatalogs(),
  de: emptyCatalogs(),
} satisfies Record<LanguageCode, LanguageCatalogs>;

/** Puts the catalogs of one language into the table. */
export function installCatalogs(language: LanguageCode, catalogs: Partial<LanguageCatalogs>): void {
  Object.assign(CATALOGS[language], catalogs);
}
