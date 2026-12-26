/**
 * The names of the translation catalogs, with no catalog in it.
 *
 * It is separate from `catalogs.ts` because the browser needs the names without
 * the copy of both languages.
 *
 * THE NAMES COME FROM THE SHELL CONTRACT, so a namespace the contract lists and
 * a bundle forgets is a compile error.
 */
import { NAMESPACES as SHELL_NAMESPACES } from '../lib/shell/contract';

/** A translation catalog: nested objects bottoming out in strings. */
export type Catalog = { readonly [key: string]: string | Catalog };

/**
 * Every registered namespace. `welcome` is not in the contract, because
 * `/welcome` is a redirect to `/` now. Its copy stays registered as long as the
 * unlinked `routes/welcome.tsx` that reads it is in the tree.
 */
export const NAMESPACES = [...SHELL_NAMESPACES, 'welcome'] as const;

export type Namespace = (typeof NAMESPACES)[number];

/** The namespaces of server pages only. The legal texts are long, and no app screen shows them. */
export const DOCUMENT_NAMESPACES = ['legal', 'welcome'] as const satisfies readonly Namespace[];

export type DocumentNamespace = (typeof DOCUMENT_NAMESPACES)[number];

export type AppNamespace = Exclude<Namespace, DocumentNamespace>;

/** All the copy of one language. */
export type LanguageCatalogs = Record<Namespace, Catalog>;
export type AppCatalogs = Record<AppNamespace, Catalog>;
export type DocumentCatalogs = Record<DocumentNamespace, Catalog>;

/** The namespace a key without a prefix is looked up in. */
export const DEFAULT_NAMESPACE: Namespace = 'common';
