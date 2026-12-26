/**
 * What one document knows about itself: which of the two worlds it is, and in
 * which language it starts.
 *
 * TWO WORLDS. An APP document is the static shell: the same bytes for every app
 * path and every reader, so nothing in it depends on the request. A SERVER
 * document is written per request: the account doors, the legal pages, and the
 * old screens that still read a loader.
 *
 * THE FACTS TRAVEL IN ATTRIBUTES OF `<html>`, not in loader data. The browser
 * needs them before the first render (which language to load) and again while it
 * hydrates (the same attributes must come out), and a loader answer is not there
 * yet at the first moment. The app document carries no attribute at all, so it is
 * also what a broken server page reads as, and that is the harmless direction.
 *
 * The default of the context is a server document that is not counted: it is what
 * a component test gets when it renders something without a document around it.
 */
import { createContext, useContext } from 'react';

import { DEFAULT_LANGUAGE, toLanguageCode, type LanguageCode } from '#app/i18n/language-prefs';

export type World = 'app' | 'server';

export interface DocumentInfo {
  world: World;
  language: LanguageCode;
  /** Whether this page loads the tracker. Always false in the app world. */
  isAnalyticsEnabled: boolean;
  /** Set on the server only. A browser hides the nonce from scripts, so nothing in the page can read it back. */
  nonce?: string;
}

const DocumentInfoContext = createContext<DocumentInfo>({
  world: 'server',
  language: DEFAULT_LANGUAGE,
  isAnalyticsEnabled: false,
});

export const DocumentInfoProvider = DocumentInfoContext.Provider;

export function useDocumentInfo(): DocumentInfo {
  return useContext(DocumentInfoContext);
}

/** The attributes `<html>` carries for this document. */
export interface DocumentAttributes {
  'data-server-lang'?: LanguageCode;
  'data-analytics'?: '';
}

export function documentAttributes({ world, language, isAnalyticsEnabled }: DocumentInfo): DocumentAttributes {
  if (world === 'app') return {};
  if (!isAnalyticsEnabled) return { 'data-server-lang': language };
  return { 'data-server-lang': language, 'data-analytics': '' };
}

/** The part of `document.documentElement` this module reads. */
export interface DocumentRoot {
  lang: string;
  hasAttribute(name: string): boolean;
}

/** Reads back what {@link documentAttributes} wrote. The head script has set `lang` in the app world. */
export function readDocumentInfo(root: DocumentRoot): DocumentInfo {
  return {
    world: root.hasAttribute('data-server-lang') ? 'server' : 'app',
    language: toLanguageCode(root.lang),
    isAnalyticsEnabled: root.hasAttribute('data-analytics'),
  };
}
