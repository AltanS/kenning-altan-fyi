/**
 * The names of the translation catalogs, with no catalog in it.
 *
 * It is separate from `catalogs.ts` because the browser needs the names without
 * the copy of both languages.
 *
 * THE NAMES COME FROM THE SHELL CONTRACT, so a namespace the contract lists and
 * a bundle forgets is a compile error.
 */
import { NAMESPACES } from '../lib/shell/contract';

export { NAMESPACES };

/** A translation catalog: nested objects bottoming out in strings. */
export type Catalog = { readonly [key: string]: string | Catalog };

export type Namespace = (typeof NAMESPACES)[number];

/** The namespace of server pages only. The legal texts are long, and no app screen shows them. */
export const DOCUMENT_NAMESPACES = ['legal'] as const satisfies readonly Namespace[];

export type DocumentNamespace = (typeof DOCUMENT_NAMESPACES)[number];

export type AppNamespace = Exclude<Namespace, DocumentNamespace>;

/** All the copy of one language. */
export type LanguageCatalogs = Record<Namespace, Catalog>;
export type AppCatalogs = Record<AppNamespace, Catalog>;
export type DocumentCatalogs = Record<DocumentNamespace, Catalog>;

/** The namespace a key without a prefix is looked up in. */
export const DEFAULT_NAMESPACE: Namespace = 'common';
