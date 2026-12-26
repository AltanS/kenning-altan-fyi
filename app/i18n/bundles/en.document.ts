/** The English copy that only server pages render. The app never loads it. */
import legal from '../../locales/en/legal.json';
import welcome from '../../locales/en/welcome.json';
import type { DocumentCatalogs } from '../namespaces';

export default { legal, welcome } satisfies DocumentCatalogs;
