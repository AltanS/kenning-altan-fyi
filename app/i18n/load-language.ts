/**
 * Loads the copy of one language into a browser page, before the first render.
 *
 * BROWSER ONLY. `entry.client.tsx` is the one caller. The four chunks are the
 * only place where the build splits the copy, so the imports are dynamic here
 * on purpose.
 */
import type { World } from '#app/lib/shell/document-info';
import { installCatalogs } from './catalogs.browser';
import i18n from './i18n';
import type { LanguageCode } from './language-prefs';
import type { AppCatalogs, DocumentCatalogs } from './namespaces';

const APP_COPY = {
  en: () => import('./bundles/en.app'),
  de: () => import('./bundles/de.app'),
} satisfies Record<LanguageCode, () => Promise<{ default: AppCatalogs }>>;

/** The legal pages and the front door. Only a server document can show them. */
const DOCUMENT_COPY = {
  en: () => import('./bundles/en.document'),
  de: () => import('./bundles/de.document'),
} satisfies Record<LanguageCode, () => Promise<{ default: DocumentCatalogs }>>;

/**
 * Fills both readers of the copy: i18next, and the table that titles come from.
 *
 * @throws when a chunk cannot be loaded. A page with raw keys on it would be worse than no page.
 */
export async function loadLanguage({ language, world }: { language: LanguageCode; world: World }): Promise<void> {
  const loads = world === 'app' ? [APP_COPY[language]()] : [APP_COPY[language](), DOCUMENT_COPY[language]()];
  for (const { default: catalogs } of await Promise.all(loads)) {
    installCatalogs(language, catalogs);
    for (const [namespace, catalog] of Object.entries(catalogs)) i18n.addResourceBundle(language, namespace, catalog);
  }
  await i18n.changeLanguage(language);
}
