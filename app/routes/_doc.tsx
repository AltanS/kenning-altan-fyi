/**
 * The layout around every page that a server writes: the account doors, the legal
 * pages, sources, the public answers, the operator screens and the 404.
 *
 * It draws nothing. It is the one place for what all of them need from a request:
 * the language, which `meta()` can only get from loader data.
 *
 * The app screens are under `_app`, in another document. See `world-guard.ts`.
 */
import { Outlet } from 'react-router';

import type { Route } from './+types/_doc';
import { resolveDocumentLanguage } from '#app/i18n/language-prefs';
import { stayInWorld } from '#app/lib/shell/world-guard';

export const clientMiddleware = [stayInWorld('server')];

export function loader({ request }: Route.LoaderArgs) {
  return { language: resolveDocumentLanguage(request.headers) };
}

export default function ServerDocumentLayout() {
  return <Outlet />;
}
