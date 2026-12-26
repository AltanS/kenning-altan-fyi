/**
 * The layout around every page that a server writes: the account doors, the legal
 * pages, sources, the public answers, the operator screens, the 404, and the old
 * screens that still read a loader.
 *
 * It draws nothing. It is the one place for what all of them need from a request:
 * the language, which `meta()` can only get from loader data, and the toast that
 * an action left in a cookie.
 *
 * The app screens are under `_app`, in another document. See `world-guard.ts`.
 */
import { data, Outlet } from 'react-router';

import type { Route } from './+types/_doc';
import { useToast } from '#app/hooks/use-toast';
import { resolveDocumentLanguage } from '#app/i18n/language-prefs';
import { stayInWorld } from '#app/lib/shell/world-guard';
import { getToast } from '#app/utils/toast.server';

export const clientMiddleware = [stayInWorld('server')];

export async function loader({ request }: Route.LoaderArgs) {
  const { toast, headers } = await getToast(request);
  // The headers drop the toast's cookie, so a reload does not show it again.
  return data({ language: resolveDocumentLanguage(request.headers), toast }, headers === null ? undefined : { headers });
}

export default function ServerDocumentLayout({ loaderData }: Route.ComponentProps) {
  useToast(loaderData.toast);
  return <Outlet />;
}
