/**
 * Old app paths that have no screen any more. Each one leads to the screen that
 * took over its job (`APP_REDIRECTS` of the shell contract).
 *
 * IN THE BROWSER, not on the server: an app path always gets the static document,
 * so an installed app follows an old link offline too. Text of an old address is
 * in the fragment by now (`old-address.ts`), and it stays there.
 */
import { redirect } from 'react-router';

import type { Route } from './+types/redirects';
import { redirectTarget } from '#app/lib/shell/old-address';

export function clientLoader({ request }: Route.ClientLoaderArgs): never {
  const { pathname } = new URL(request.url);
  throw redirect(`${redirectTarget(pathname) ?? '/'}${window.location.hash}`);
}

/** Never on the screen. Without a component React Router takes the route for an endpoint. */
export default function RedirectRoute() {
  return null;
}
