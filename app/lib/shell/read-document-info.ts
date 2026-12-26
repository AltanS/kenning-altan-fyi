/**
 * The browser's half of `document-info.ts`: what this page says about itself.
 *
 * A file of its own, because links and components need the facts and only the
 * start of the page and the world guard read the document.
 */
import { toLanguageCode } from '#app/i18n/language-prefs';
import type { DocumentInfo } from './document-info';

/** The part of `document.documentElement` this module reads. */
export interface DocumentRoot {
  lang: string;
  hasAttribute(name: string): boolean;
}

/** Reads back what `documentAttributes` wrote. The head script has set `lang` in the app world. */
export function readDocumentInfo(root: DocumentRoot): DocumentInfo {
  return {
    world: root.hasAttribute('data-server-lang') ? 'server' : 'app',
    language: toLanguageCode(root.lang),
    isAnalyticsEnabled: root.hasAttribute('data-analytics'),
  };
}
